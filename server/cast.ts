import { castLog, type ReceiverEvent } from './cast-log.ts';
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

export type CastMessage = { notify: number; position: number } | { event: ReceiverEvent } | { ready: true } | { id: string; position: number } | { command: VideoCommand };

export function createCast(preferences: ReturnType<typeof castPreferences>,
  play: (id: string, position: number) => void, control: (command: VideoCommand) => void,
  launch = (name: string) => new Worker(join(import.meta.dirname, 'cast-worker.ts'), {
    workerData: name, env: {}, execArgv: [],
  }), log = castLog()) {
  let worker: Worker | undefined;
  let status: CastSettings['status'] = preferences.read().enabled ? 'waiting' : 'off';
  const snapshot = () => ({ ...preferences.read(), status });

  let retry: NodeJS.Timeout | undefined;
  let delay = 15_000;
  function scheduleRetry() {
    status = 'failed';
    log.event('receiver retry scheduled', { delayMs: delay });
    retry = setTimeout(() => sync(true), delay);
    delay = Math.min(delay * 2, 300_000);
  }

  function sync(connected: boolean) {
    clearTimeout(retry);
    if (worker) {
      log.event('stopping receiver', { connected });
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
      log.event('starting receiver');
      const active = launch(name);
      worker = active;
      const timeout = setTimeout(() => {
        if (worker === active) log.event('receiver startup timed out', {}, true);
        void active.terminate();
      }, 30_000);
      active.on('message', (message: CastMessage) => {
        if (worker !== active) return;
        if ('notify' in message) {
          log.event('receiver state notification', { status: message.notify, position: message.position });
        } else if ('event' in message) {
          const issue = !['sender connected', 'sender disconnected', 'advancing queue'].includes(message.event);
          log.event(message.event, {}, issue);
        } else if ('ready' in message) {
          log.event('receiver ready');
          clearTimeout(timeout);
          delay = 15_000;
          status = 'ready';
        } else if ('id' in message) {
          if (typeof message.id === 'string' && isYouTubeVideoId(message.id) &&
            Number.isFinite(message.position) && message.position >= 0) play(message.id, message.position);
          else log.event('invalid play request');
        } else {
          const command = parseVideoCommand(message.command);
          if (command) control(command);
        }
      });
      function failed(code?: number) {
        clearTimeout(timeout);
        if (worker !== active) return;
        log.event(code === undefined ? 'receiver worker error' : 'receiver exited', { code }, true);
        worker = undefined;
        scheduleRetry();
        control({ action: 'close' });
      }
      active.on('error', () => failed());
      active.on('exit', failed);
    } catch {
      log.event('receiver launch failed', {}, true);
      scheduleRetry();
    }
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
