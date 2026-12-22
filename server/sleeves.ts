import { createHash } from 'node:crypto';
import { statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SleeveArt } from '../src/modules/sonos/types.ts';
import { sleeveReleases, type MusicBrainzReader, type Track } from './musicbrainz.ts';

const day = 86_400_000;
const GiB = 1024 ** 3;
type Image = { id: number; approved: boolean; front: boolean; back: boolean; types: string[]; comment?: string };
type Format = NonNullable<SleeveArt['format']>;
type Scans = { format: Format; front: Buffer; back?: Buffer; label?: Buffer };

async function archive(path: string, request: typeof fetch, signal: AbortSignal) {
  const response = await request('https://coverartarchive.org/release/' + path, { signal });
  if (response.status === 404) {
    await response.body?.cancel();
    return;
  }
  if (!response.ok || !response.body) throw new Error('Archive unavailable');
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 5 * 1024 ** 2) throw new Error('Oversized artwork');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function discover(track: Track, read: MusicBrainzReader, request: typeof fetch): Promise<Scans | undefined> {
  const releases = await sleeveReleases(track, read, 'vinyl');
  const signal = AbortSignal.timeout(30_000);
  let fallback: Scans | undefined;
  async function jpeg(id: string, image: Image, size = 1200): Promise<Buffer | undefined> {
    const bytes = await archive(`${id}/${image.id}-${size}.jpg`, request, signal);
    if (!bytes && size === 1200) return jpeg(id, image, 500);
    if (bytes && bytes.readUIntBE(0, 3) !== 0xffd8ff) throw new Error('Invalid artwork');
    return bytes;
  }
  async function findPair(ids: string[], format: Format) {
    for (const id of ids) {
      const index = await archive(id + '/', request, signal);
      if (!index) continue;
      const { images } = JSON.parse(index.toString()) as { images: Image[] };
      const scans = images.filter(image => image.approved && Number.isSafeInteger(image.id));
      const front = scans.find(image => image.front || image.types.includes('Front'));
      if (!front) continue;
      const back = scans.find(image => image.id !== front.id && (image.back || image.types.includes('Back')));
      if (!back && (fallback || format !== 'Vinyl')) continue;
      // Only use explicit vinyl label scans on the turntable.
      const label = format === 'Vinyl' && scans.find(image => image.types.includes('Medium') && /\blabel\b/i.test(image.comment ?? ''));
      const [cover, rear, center] = await Promise.all([
        jpeg(id, front), back ? jpeg(id, back) : undefined,
        label ? jpeg(id, label, 500).catch(() => undefined) : undefined,
      ]);
      if (!cover) continue;
      if (rear) return { front: cover, back: rear, label: center, format };
      if (format === 'Vinyl') fallback ??= { format, front: cover, label: center };
    }
  }
  try {
    const vinyl = await findPair(releases.slice(0, 6), 'Vinyl');
    if (vinyl) return vinyl;
    const discs = await sleeveReleases(track, read, 'CD');
    const cd = await findPair(discs.slice(0, 3), 'CD');
    if (cd) return cd;
    const tapes = await sleeveReleases(track, read, 'Cassette');
    return await findPair(tapes.slice(0, 2), 'Cassette') ?? fallback;
  } catch (error) {
    // A later archive outage should not discard a usable vinyl cover.
    if (fallback) return fallback;
    throw error;
  }
}

export function openSleeves(directory: string, read: MusicBrainzReader, request = fetch, budget = 8 * GiB) {
  // Separate disposable database. Deleted pages are reused without rewriting the library.
  const db = new DatabaseSync(join(directory, 'sleeves.sqlite'));
  db.exec(`CREATE TABLE IF NOT EXISTS sleeves (
    album TEXT PRIMARY KEY, version TEXT UNIQUE, saved INTEGER, bytes INTEGER, front BLOB, back BLOB, label BLOB
  ); CREATE INDEX IF NOT EXISTS sleeves_age ON sleeves(saved, bytes)`);
  if (!db.prepare('PRAGMA table_info(sleeves)').all().some(column => column.name === 'format')) {
    db.exec("ALTER TABLE sleeves ADD COLUMN format TEXT DEFAULT 'Vinyl'");
  }
  const pending = new Map<string, Promise<SleeveArt>>();
  function urls(version: string, back: boolean, label: boolean, format: Format): SleeveArt {
    const url = '/api/sonos?scan=' + version + '&side=';
    return { format, front: url + 'front', back: back ? url + 'back' : undefined, label: label ? url + 'label' : undefined };
  }
  async function load(album: string, track: Track, cached?: SleeveArt): Promise<SleeveArt> {
    const { bavail, bsize } = await statfs(directory);
    if (bavail * bsize < 4 * GiB + 16 * 1024 ** 2) return cached ?? {};
    const scans = await discover(track, read, request);
    if (cached && !scans?.back) {
      db.prepare('UPDATE sleeves SET saved = ? WHERE album = ?').run(Date.now(), album);
      return cached;
    }
    const { front, back, label } = scans ?? {};
    const bytes = (front?.length ?? 0) + (back?.length ?? 0) + (label?.length ?? 0);
    if (bytes > budget) return cached ?? {};
    const version = front ? createHash('sha256').update(album).update(front).update(back ?? '').update(label ?? '').digest('hex') : null;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM sleeves WHERE album = ?').run(album);
      const totals = db.prepare('SELECT coalesce(sum(bytes),0) AS used, count(*) AS n FROM sleeves').get()!;
      let used = Number(totals.used);
      let n = Number(totals.n);
      while (used + bytes > budget || n >= 50_000) {
        const removed = db.prepare('DELETE FROM sleeves WHERE album = (SELECT album FROM sleeves ORDER BY saved LIMIT 1) RETURNING bytes').get()!;
        used -= Number(removed.bytes);
        n--;
      }
      db.prepare('INSERT INTO sleeves VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(album, version, Date.now(), bytes, front ?? null, back ?? null, label ?? null, scans?.format ?? null);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return version ? urls(version, !!back, !!label, scans?.format ?? 'Vinyl') : {};
  }
  return {
    async lookup(track: Track): Promise<SleeveArt> {
      const album = JSON.stringify([track.artist, track.album]).toLowerCase();
      const hit = db.prepare('SELECT version, saved, format, back IS NOT NULL AS rear, label IS NOT NULL AS center FROM sleeves WHERE album = ?').get(album);
      const cached = hit?.version ? urls(String(hit.version), !!hit.rear, !!hit.center, hit.format as Format) : undefined;
      if (hit && (hit.rear || Date.now() - Number(hit.saved) < day)) return cached ?? {};
      const existing = pending.get(album);
      if (existing) return existing;
      if (pending.size >= 3) throw new Error('Archive busy');
      const task = load(album, track, cached).catch(error => {
        if (cached) return cached;
        throw error;
      }).finally(() => pending.delete(album));
      pending.set(album, task);
      return task;
    },
    image(version: string, side: string) {
      if (!['front', 'back', 'label'].includes(side)) return;
      return db.prepare(`SELECT ${side} AS image FROM sleeves WHERE version = ?`).get(version)?.image as Uint8Array | undefined;
    },
    close: () => db.close(),
  };
}
