import { Worker } from 'node:worker_threads';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { CastSettings, VideoCommand, VideoPlayerState } from '../src/domain/wallVideo.ts';
import { parseVideoCommand } from '../src/domain/wallVideo.ts';
import { isYouTubeVideoId } from '../src/domain/youtube.ts';

export function castPreferences(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS youtube_cast (
    id INTEGER PRIMARY KEY CHECK(id = 1), enabled INTEGER NOT NULL, name TEXT NOT NULL, revision INTEGER NOT NULL
  );
  INSERT OR IGNORE INTO youtube_cast VALUES (1, 0, 'Daylight', 0)`);
  return {
    read() {
      const row = db.prepare('SELECT * FROM youtube_cast').get()!;
      return { enabled: !!row.enabled, name: String(row.name), revision: Number(row.revision) };
    },
    apply({ enabled, name, revision }: CastSettings) {
      return !!db.prepare('UPDATE youtube_cast SET enabled=?, name=?, revision=revision+1 WHERE revision=?')
        .run(Number(enabled), name, revision).changes;
    },
  };
}

export type CastMessage = { ready: true } | { id: string; position: number } | { command: VideoCommand };

export function createCast(preferences: ReturnType<typeof castPreferences>,
  play: (id: string, position: number) => void, control: (command: VideoCommand) => void,
  launch = (name: string) => new Worker(join(import.meta.dirname, 'cast-worker.ts'), {
    workerData: name, env: {}, execArgv: [],
  })) {
  let worker: Worker | undefined;
  let status: CastSettings['status'] = preferences.read().enabled ? 'waiting' : 'off';
  const snapshot = () => ({ ...preferences.read(), status });

  let retry: NodeJS.Timeout | undefined;
  let delay = 15_000;
  function scheduleRetry() {
    status = 'failed';
    retry = setTimeout(() => sync(true), delay);
    delay = Math.min(delay * 2, 300_000);
  }

  function sync(connected: boolean) {
    clearTimeout(retry);
    if (worker) {
      control({ action: 'close' });
      void worker.terminate();
      worker = undefined;
    }
    // The SSE close event can arrive after SQLite has shut down.
    if (!connected) {
      if (status !== 'off') status = 'waiting';
      return;
    }
    const { enabled, name } = preferences.read();
    status = enabled ? 'starting' : 'off';
    if (!enabled) return;
    try {
      const active = launch(name);
      worker = active;
      const timeout = setTimeout(() => { void active.terminate(); }, 30_000);
      active.on('message', (message: CastMessage) => {
        if (worker !== active) return;
        if ('ready' in message) {
          clearTimeout(timeout);
          delay = 15_000;
          status = 'ready';
        } else if ('id' in message) {
          if (typeof message.id === 'string' && isYouTubeVideoId(message.id) &&
            Number.isFinite(message.position) && message.position >= 0) play(message.id, message.position);
        } else {
          const command = parseVideoCommand(message.command);
          if (command) control(command);
        }
      });
      function failed() {
        clearTimeout(timeout);
        if (worker !== active) return;
        worker = undefined;
        scheduleRetry();
        control({ action: 'close' });
      }
      active.on('error', failed);
      active.on('exit', failed);
    } catch { scheduleRetry(); }
  }
  return {
    snapshot, sync,
    report(player: VideoPlayerState | null) { worker?.postMessage(player); },
    apply(input: Record<string, unknown>, connected: boolean) {
      const { enabled, name, revision } = input;
      if (typeof enabled !== 'boolean' || typeof name !== 'string' || !/^[\p{L}\p{N} _.-]{1,40}$/u.test(name)
        || !name.trim() || typeof revision !== 'number' || !Number.isSafeInteger(revision)) return 400;
      if (!preferences.apply({ enabled, name: name.trim(), revision })) return 409;
      delay = 15_000;
      if (connected) sync(true);
      else status = enabled ? 'waiting' : 'off';
      return 200;
    },
  };
}
