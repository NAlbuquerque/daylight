import type { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { Zip, ZipPassThrough } from 'fflate';
import { awards, defaultPartyTheme, isPartyTheme, type PartyThemeId, type PartyPhoto } from '../src/domain/photos.ts';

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
  const list = db.prepare(`SELECT id, party_photos.rowid AS entry, message
    FROM party_photos JOIN photos USING(id) WHERE removed = 0 ORDER BY entry`);
  const available = db.prepare('SELECT 1 FROM party_photos JOIN photos USING(id) WHERE removed = 0 LIMIT 1');
  const insert = db.prepare('INSERT INTO party_photos VALUES (?, ?)');
  const vote = db.prepare(`INSERT OR REPLACE INTO party_votes
    SELECT ?, ?, party_photos.rowid FROM party_photos JOIN photos USING(id)
    WHERE party_photos.rowid = ? AND removed = 0`);
  const tally = db.prepare(`SELECT category, entry, COUNT(*) AS votes FROM party_votes
    GROUP BY category, entry ORDER BY votes DESC, entry`);
  const image = db.prepare('SELECT jpeg FROM photos WHERE id = ? AND removed = 0');
  const saved = db.prepare('SELECT started, theme FROM photo_party').get();
  let started = Number(saved?.started ?? 0);
  let theme = isPartyTheme(saved?.theme) ? saved.theme : defaultPartyTheme;
  const newKey = () => 'party-' + randomBytes(18).toString('base64url');
  let key = newKey();

  function snapshots(): PartyPhoto[] {
    const photos = list.all().map(row => ({
      id: String(row.id), number: Number(row.entry), message: String(row.message), awards: [] as string[],
    }));
    const results = tally.all();
    for (const category of awards) {
      const leader = results.find(row => row.category === category && photos.some(photo => photo.number === row.entry));
      photos.find(photo => photo.number === leader?.entry)?.awards.push(category);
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
      if (started) return;
      const now = Date.now();
      db.exec('BEGIN');
      try {
        db.exec('DELETE FROM party_votes; DELETE FROM party_photos');
        db.prepare('INSERT INTO photo_party (started, theme) VALUES (?, ?)').run(now, selected);
        db.exec('COMMIT');
        theme = selected;
        started = now;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    end() {
      db.exec('DELETE FROM photo_party');
      started = 0;
      key = newKey();
    },
    currentTheme: () => theme,
    accepts: (token: unknown) => !!started && token === key,
    add: (id: string, message: string) => insert.run(id, message),
    vote(voter: string, category: string, number: number) {
      if (!/^[0-9a-f]{32}$/.test(voter) || !awards.some(name => name === category) || !Number.isSafeInteger(number)) return false;
      return !!vote.run(voter, category, number).changes;
    },
    wall: () => started ? { started, theme, key, photos: snapshots() } : undefined,
    snapshots, album, hasAlbum: () => !!available.get(),
  };
}
