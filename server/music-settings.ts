import type { DatabaseSync } from 'node:sqlite';
import type { MusicOverride, MusicSettings } from '../src/domain/uiConfig.ts';

export function musicDefaults(env: Record<string, string | undefined>): MusicSettings {
  const musicBrainz = !!env.HOMECALENDAR_MUSICBRAINZ_CONTACT?.trim();
  return {
    revision: 0,
    overrides: { gemini: 'default', musicBrainz: 'default' },
    available: { gemini: !!env.HOMECALENDAR_GEMINI_API_KEY?.trim(), musicBrainz },
    defaults: { gemini: env.HOMECALENDAR_GEMINI_LINER_NOTES === '1', musicBrainz },
  };
}

function valid(value: unknown): value is MusicOverride {
  return value === 'default' || value === 'on' || value === 'off';
}

export function openMusicSettings(db: DatabaseSync, env: Record<string, string | undefined>) {
  db.exec(`CREATE TABLE IF NOT EXISTS music_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, gemini TEXT NOT NULL, musicBrainz TEXT NOT NULL
  );
  INSERT OR IGNORE INTO music_settings VALUES (1, 0, 'default', 'default')`);
  const read = db.prepare('SELECT revision, gemini, musicBrainz FROM music_settings WHERE id = 1');
  const write = db.prepare('UPDATE music_settings SET revision = revision + 1, gemini = ?, musicBrainz = ? WHERE revision = ?');
  const base = musicDefaults(env);
  function snapshot(): MusicSettings {
    const row = read.get()!;
    return { ...base, revision: Number(row.revision), overrides: {
      gemini: valid(row.gemini) ? row.gemini : 'default',
      musicBrainz: valid(row.musicBrainz) ? row.musicBrainz : 'default',
    } };
  }
  function apply(revision: unknown, overrides: unknown) {
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || !overrides || typeof overrides !== 'object'
      || !('gemini' in overrides) || !('musicBrainz' in overrides) || Object.keys(overrides).length !== 2
      || !valid(overrides.gemini) || !valid(overrides.musicBrainz)) {
      return { code: 400, body: { error: 'Invalid music settings.' } };
    }
    const current = snapshot();
    for (const provider of ['gemini', 'musicBrainz'] as const) {
      if (!base.available[provider] && overrides[provider] === 'on' && current.overrides[provider] !== 'on') {
        return { code: 400, body: { error: 'Set up the required credentials on the Pi first.' } };
      }
    }
    if (!write.run(overrides.gemini, overrides.musicBrainz, revision).changes) {
      return { code: 409, body: { error: 'Music settings changed on another screen. Review the latest choices and try again.', latest: snapshot() } };
    }
    return { code: 200, body: snapshot() };
  }
  return { snapshot, apply };
}
