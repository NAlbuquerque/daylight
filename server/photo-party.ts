import type { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { Zip, ZipPassThrough } from 'fflate';
import { awards, defaultPartyTheme, isPartyTheme, type PartyThemeId, type PartyAlbumSummary, type PartyPhoto } from '../src/domain/photos.ts';

export function openParty(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS photo_party (started INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS party_photos (id TEXT PRIMARY KEY REFERENCES photos(id), message TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS party_votes (
      voter TEXT NOT NULL, category TEXT NOT NULL, entry INTEGER NOT NULL,
      PRIMARY KEY (voter, category)
    );
  `);
  if (!db.prepare('PRAGMA table_info(photo_party)').all().some(column => column.name === 'theme')) {
    db.exec("ALTER TABLE photo_party ADD COLUMN theme TEXT NOT NULL DEFAULT 'nye-2027'");
  }
  if (!db.prepare('PRAGMA table_info(party_photos)').all().some(column => column.name === 'message')) {
    db.exec("ALTER TABLE party_photos ADD COLUMN message TEXT NOT NULL DEFAULT ''");
  }
  // Older releases kept one set of entries, even after the party ended.
  // Preserve that album with its original vote numbers. A missing start time
  // means it had already ended when the database was upgraded.
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='party_albums'").get()) {
    db.exec('BEGIN');
    try {
      db.exec(`
        CREATE TABLE party_albums (
          album INTEGER PRIMARY KEY, started INTEGER NOT NULL, theme TEXT NOT NULL, live INTEGER NOT NULL
        );
        CREATE UNIQUE INDEX party_one_live ON party_albums(live) WHERE live = 1;
        CREATE TABLE party_entries (
          album INTEGER NOT NULL REFERENCES party_albums, entry INTEGER NOT NULL,
          id TEXT UNIQUE NOT NULL REFERENCES photos(id), message TEXT NOT NULL,
          PRIMARY KEY (album, entry)
        );
        CREATE TABLE party_ballots (
          album INTEGER NOT NULL, voter TEXT NOT NULL, category TEXT NOT NULL, entry INTEGER NOT NULL,
          PRIMARY KEY (album, voter, category),
          FOREIGN KEY (album, entry) REFERENCES party_entries(album, entry)
        );
        INSERT INTO party_albums SELECT 1, started, theme, 1 FROM photo_party;
        INSERT INTO party_albums SELECT 1, 0, 'nye-2027', 0
          WHERE NOT EXISTS (SELECT 1 FROM party_albums) AND EXISTS (SELECT 1 FROM party_photos);
        INSERT INTO party_entries SELECT 1, rowid, id, message FROM party_photos;
        INSERT INTO party_ballots SELECT 1, voter, category, entry FROM party_votes
          WHERE entry IN (SELECT entry FROM party_entries);
        DELETE FROM party_votes;
        DELETE FROM party_photos;
        DELETE FROM photo_party;
        COMMIT;
      `);
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }
  if (!db.prepare('PRAGMA table_info(party_albums)').all().some(column => column.name === 'share_key')) {
    db.exec('ALTER TABLE party_albums ADD COLUMN share_key TEXT');
  }
  // A guest may still have a voting number on screen after its photo is deleted.
  if (!db.prepare('PRAGMA table_info(party_albums)').all().some(column => column.name === 'last_entry')) {
    db.exec('ALTER TABLE party_albums ADD COLUMN last_entry INTEGER NOT NULL DEFAULT 0');
  }
  const list = db.prepare(`SELECT id, entry, message FROM party_entries JOIN photos USING(id)
    WHERE album = ? AND removed = 0 ORDER BY entry`);
  // Private parties expose only the visible voting numbers, never photo IDs or messages.
  const choices = db.prepare(`SELECT entry AS number, CASE WHEN share_key IS NOT NULL THEN id END AS photo
    FROM party_entries JOIN photos USING(id) JOIN party_albums USING(album)
    WHERE album = ? AND live = 1 AND removed = 0 ORDER BY entry DESC`);
  const summaries = db.prepare(`SELECT album, started, theme, live, share_key, COUNT(photos.id) AS total, COUNT(party_entries.id) - COUNT(photos.id) AS removed_count
    FROM party_albums LEFT JOIN party_entries USING(album) LEFT JOIN photos ON photos.id = party_entries.id AND removed = 0
    GROUP BY album HAVING live = 1 OR total > 0 OR share_key IS NOT NULL ORDER BY album DESC`);
  const insert = db.prepare(`INSERT INTO party_entries (album, entry, id, message)
    SELECT album, MAX(last_entry, COALESCE((SELECT MAX(entry) FROM party_entries WHERE album = ?), 0)) + 1, ?, ?
    FROM party_albums WHERE album = ?`);
  const vote = db.prepare(`INSERT OR REPLACE INTO party_ballots
    SELECT album, ?, ?, entry FROM party_entries JOIN photos USING(id)
    WHERE album = ? AND entry = ? AND removed = 0`);
  const tally = db.prepare(`SELECT category, entry, COUNT(*) AS votes FROM party_ballots
    WHERE album = ? GROUP BY category, entry ORDER BY votes DESC, entry`);
  const image = db.prepare('SELECT jpeg FROM photos WHERE id = ? AND removed = 0');
  const shared = db.prepare('SELECT album, theme, started, live FROM party_albums WHERE share_key = ? OR (album = ? AND share_key IS NOT NULL)');
  const sharedPhoto = db.prepare(`SELECT jpeg FROM party_entries JOIN photos USING(id)
    WHERE album = ? AND id = ? AND removed = 0`);
  const saved = db.prepare('SELECT * FROM party_albums WHERE live = 1').get();
  let active = Number(saved?.album ?? 0);
  let started = Number(saved?.started ?? 0);
  let theme = isPartyTheme(saved?.theme) ? saved.theme : defaultPartyTheme;
  const newKey = () => 'party-' + randomBytes(18).toString('base64url');
  let key = newKey();

  function albums(): PartyAlbumSummary[] {
    return summaries.all().map(row => ({
      id: Number(row.album), started: Number(row.started), live: !!row.live, count: Number(row.total), removedCount: Number(row.removed_count),
      ...(typeof row.share_key === 'string' && { shareKey: row.share_key }),
      theme: isPartyTheme(row.theme) ? row.theme : defaultPartyTheme,
    }));
  }

  function snapshots(id: number, includeVotes = false): PartyPhoto[] {
    const photos: PartyPhoto[] = list.all(id).map(row => ({
      id: String(row.id), number: Number(row.entry), message: String(row.message), awards: [] as string[],
    }));
    const byEntry = new Map(photos.map(photo => [photo.number, photo]));
    const results = tally.all(id);
    for (const category of awards) {
      let best = 0;
      for (const row of results) {
        if (row.category !== category) continue;
        const photo = byEntry.get(Number(row.entry));
        if (!photo) continue;
        const count = Number(row.votes);
        if (includeVotes) (photo.votes ??= {})[category] = count;
        // Tallies are descending. Ignore removed photos and recognize every tied leader.
        if (!best) best = count;
        if (count === best) photo.awards.push(category);
      }
    }
    return photos;
  }

  // Yield one uncompressed JPEG at a time to limit Pi memory during downloads.
  function* album(photos: PartyPhoto[]) {
    const chunks: Uint8Array[] = [];
    const zip = new Zip((error, data) => {
      if (error) throw error;
      chunks.push(data);
    });
    const notes = [];
    for (const photo of photos) {
      const jpeg = image.get(photo.id)?.jpeg;
      if (!(jpeg instanceof Uint8Array)) continue;
      const name = String(photo.number).padStart(3, '0') + '.jpg';
      const file = new ZipPassThrough(name);
      zip.add(file);
      file.push(jpeg, true);
      yield* chunks.splice(0);
      notes.push([name, ...photo.awards, photo.message].filter(Boolean).join(' · '));
    }
    const text = new ZipPassThrough('Guestbook.txt');
    zip.add(text);
    text.push(Buffer.from(notes.join('\n')), true);
    zip.end();
    yield* chunks;
  }

  return {
    start(selected: PartyThemeId) {
      if (active) return;
      const now = Date.now();
      const result = db.prepare('INSERT INTO party_albums (started, theme, live) VALUES (?, ?, 1)').run(now, selected);
      active = Number(result.lastInsertRowid);
      theme = selected;
      started = now;
    },
    end() {
      db.prepare('UPDATE party_albums SET live = 0 WHERE album = ?').run(active);
      active = 0;
      key = newKey();
    },
    currentTheme: () => theme,
    accepts: (token: unknown) => !!active && token === key,
    add: (id: string, message: string) => insert.run(active, id, message, active),
    forgetRemoved(id: string | null) {
      const targets = 'SELECT id FROM photos WHERE removed = 1 AND (? IS NULL OR id = ?)';
      db.prepare(`UPDATE party_albums SET last_entry = MAX(last_entry, COALESCE(
        (SELECT MAX(entry) FROM party_entries WHERE album = party_albums.album), 0)) WHERE live = 1`).run();
      db.prepare(`DELETE FROM party_ballots WHERE (album, entry) IN
        (SELECT album, entry FROM party_entries WHERE id IN (${targets}))`).run(id, id);
      db.prepare(`DELETE FROM party_entries WHERE id IN (${targets})`).run(id, id);
    },
    ballot: () => choices.all(active).map(row => ({
      number: Number(row.number), ...(typeof row.photo === 'string' && { id: row.photo }),
    })),
    vote(voter: string, category: string, number: number) {
      if (!/^[0-9a-f]{32}$/.test(voter) || !awards.some(name => name === category) || !Number.isSafeInteger(number)) return false;
      return !!vote.run(voter, category, active, number).changes;
    },
    wall: () => active ? { started, theme, key, photos: snapshots(active, true) } : undefined,
    deleteAlbum(id: number, deletePhotos: boolean) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const row = db.prepare('SELECT live FROM party_albums WHERE album = ?').get(id);
        if (!row || row.live) {
          db.exec('ROLLBACK');
          return row ? 409 : 404;
        }
        db.prepare('DELETE FROM party_ballots WHERE album = ?').run(id);
        const entries = db.prepare('DELETE FROM party_entries WHERE album = ? RETURNING id').all(id);
        if (deletePhotos) {
          const remove = db.prepare('DELETE FROM photos WHERE id = ?');
          for (const entry of entries) remove.run(entry.id);
        }
        db.prepare('DELETE FROM party_albums WHERE album = ?').run(id);
        db.exec('COMMIT');
        return 204;
      } catch (error) {
        if (db.isTransaction) db.exec('ROLLBACK');
        throw error;
      }
    },
    setSharing(id: number, enabled: boolean) {
      if (enabled) {
        const token = 'album-' + randomBytes(24).toString('base64url');
        return !!db.prepare('UPDATE party_albums SET share_key = COALESCE(share_key, ?) WHERE album = ?').run(token, id).changes;
      }
      return !!db.prepare('UPDATE party_albums SET share_key = NULL WHERE album = ?').run(id).changes;
    },
    shared(token: unknown) {
      if (typeof token !== 'string' || !token) return;
      const row = shared.get(token, token === key ? active : 0);
      if (row && isPartyTheme(row.theme)) return { id: Number(row.album), theme: row.theme, started: Number(row.started), live: !!row.live };
    },
    sharedPhoto: (album: number, id: string) => sharedPhoto.get(album, id)?.jpeg,
    snapshots, album, albums,
  };
}
