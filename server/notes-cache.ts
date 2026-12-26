import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { RecordingNotes } from '../src/modules/sonos/types.ts';

const year = 365 * 86_400_000;
const fiveMinutes = 300_000;

// Keep successful provider results separate so disabling one never exposes its cached data.
export function notesCache(directory?: string, limit = 50_000) {
  const memory = new Map<string, { expires: number; notes: RecordingNotes }>();
  let db: DatabaseSync | undefined;
  function disableDisk() {
    console.warn('Liner notes cache unavailable. Using memory only.');
    db?.close();
    db = undefined;
  }
  if (directory) {
    try {
      db = new DatabaseSync(join(directory, 'liner-notes.sqlite'));
      db.exec(`CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, expires INTEGER, data TEXT);
        CREATE INDEX IF NOT EXISTS notes_expiry ON notes(expires)`);
      db.prepare('DELETE FROM notes WHERE expires <= ?').run(Date.now());
    } catch { disableDisk(); }
  }
  const digest = (id: string) => createHash('sha256').update(id).digest('hex');
  return {
    get(id: string): RecordingNotes | undefined {
      let hit = memory.get(id);
      if (!hit && db) {
        try {
          const row = db.prepare('SELECT expires, data FROM notes WHERE id = ? AND expires > ?').get(digest(id), Date.now());
          if (row) hit = { expires: Number(row.expires), notes: JSON.parse(String(row.data)) };
        } catch { disableDisk(); }
      }
      if (hit && hit.expires > Date.now()) {
        return { ...hit.notes, lookups: hit.notes.lookups?.map(entry => ({ ...entry, cached: true })) };
      }
    },
    set(id: string, notes: RecordingNotes) {
      const status = notes.lookups?.[0];
      if (!status || status.outcome === 'Failed' || status.outcome === 'Rate limited') return;
      const keep = status.outcome === 'Credits found' || status.outcome === 'Notes found';
      const expires = status.at + (keep ? year : fiveMinutes);
      memory.delete(id);
      if (keep && db) {
        const data = JSON.stringify(notes);
        if (Buffer.byteLength(data) <= 16_384) {
          try {
            db.prepare('DELETE FROM notes WHERE expires <= ?').run(Date.now());
            db.prepare('INSERT OR REPLACE INTO notes VALUES (?, ?, ?)').run(digest(id), expires, data);
            db.prepare(`DELETE FROM notes WHERE rowid IN
              (SELECT rowid FROM notes ORDER BY expires, rowid LIMIT max(0, (SELECT count(*) FROM notes) - ?))`).run(limit);
            return;
          } catch { disableDisk(); }
        }
      }
      if (memory.size >= 256) memory.delete(memory.keys().next().value!);
      memory.set(id, { expires, notes });
    },
    close() { db?.close(); },
  };
}
