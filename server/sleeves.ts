import { createHash } from 'node:crypto';
import { statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SleeveArt } from '../src/modules/sonos/types.ts';
import { vinylReleases, type MusicBrainzReader, type Track } from './musicbrainz.ts';

const day = 86_400_000;
const GiB = 1024 ** 3;
type Image = { id: number; approved: boolean; front: boolean; back: boolean; types: string[]; comment?: string };
type Scans = { front: Buffer; back?: Buffer; label?: Buffer };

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
  const releases = await vinylReleases(track, read);
  const signal = AbortSignal.timeout(25_000);
  let candidate: { id: string; front: Image; back?: Image; label?: Image } | undefined;
  for (const id of releases.slice(0, 4)) {
    const index = await archive(id + '/', request, signal);
    if (!index) continue;
    const { images } = JSON.parse(index.toString()) as { images: Image[] };
    const scans = images.filter(image => image.approved && Number.isSafeInteger(image.id));
    const front = scans.find(image => image.front);
    if (!front) continue;
    const back = scans.find(image => image.back && image.id !== front.id);
    // "Medium" alone can be a photo of the entire disc.
    const label = scans.find(image => image.types.includes('Medium') && /\blabel\b/i.test(image.comment ?? ''));
    if (!candidate || back || label) candidate = { id, front, back, label };
    if (back) break;
  }
  if (!candidate) return;
  const { id, front, back, label } = candidate;
  async function jpeg(image?: Image, size = 1200) {
    if (!image) return;
    const bytes = await archive(`${id}/${image.id}-${size}.jpg`, request, signal);
    if (bytes && bytes.readUIntBE(0, 3) !== 0xffd8ff) throw new Error('Invalid artwork');
    return bytes;
  }
  const [cover, rear, center] = await Promise.all([jpeg(front), jpeg(back), jpeg(label, 500).catch(() => undefined)]);
  if (cover) return { front: cover, back: rear, label: center };
}

export function openSleeves(directory: string, read: MusicBrainzReader, request = fetch, budget = 8 * GiB) {
  // Separate disposable database. Deleted pages are reused without rewriting the library.
  const db = new DatabaseSync(join(directory, 'sleeves.sqlite'));
  db.exec(`CREATE TABLE IF NOT EXISTS sleeves (
    album TEXT PRIMARY KEY, version TEXT UNIQUE, saved INTEGER, bytes INTEGER, front BLOB, back BLOB, label BLOB
  ); CREATE INDEX IF NOT EXISTS sleeves_age ON sleeves(saved, bytes)`);
  const pending = new Map<string, Promise<SleeveArt>>();
  function urls(version: string, back: boolean, label: boolean): SleeveArt {
    const url = '/api/sonos?scan=' + version + '&side=';
    return { front: url + 'front', back: back ? url + 'back' : undefined, label: label ? url + 'label' : undefined };
  }
  async function load(album: string, track: Track): Promise<SleeveArt> {
    const { bavail, bsize } = await statfs(directory);
    if (bavail * bsize < 4 * GiB + 16 * 1024 ** 2) return {};
    const scans = await discover(track, read, request);
    const { front, back, label } = scans ?? {};
    const bytes = (front?.length ?? 0) + (back?.length ?? 0) + (label?.length ?? 0);
    if (bytes > budget) return {};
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
      db.prepare('INSERT INTO sleeves VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(album, version, Date.now(), bytes, front ?? null, back ?? null, label ?? null);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return version ? urls(version, !!back, !!label) : {};
  }
  return {
    async lookup(track: Track): Promise<SleeveArt> {
      const album = JSON.stringify([track.artist, track.album]).toLowerCase();
      const hit = db.prepare('SELECT version, saved, back IS NOT NULL AS rear, label IS NOT NULL AS center FROM sleeves WHERE album = ?').get(album);
      if (hit?.version) return urls(String(hit.version), !!hit.rear, !!hit.center);
      if (hit && Date.now() - Number(hit.saved) < day) return {};
      const existing = pending.get(album);
      if (existing) return existing;
      if (pending.size >= 3) throw new Error('Archive busy');
      const task = load(album, track).finally(() => pending.delete(album));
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
