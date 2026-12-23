import type { DatabaseSync } from 'node:sqlite';
import type { ActivitySource, EventLifetime, LogEntry, LogLevel, ModuleEvent } from '../src/domain/activity.ts';

export function openActivity(database: DatabaseSync) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS module_logs (
      id INTEGER PRIMARY KEY, source TEXT NOT NULL, message TEXT NOT NULL, level TEXT NOT NULL, createdAt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS module_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL, message TEXT NOT NULL, lifetime TEXT NOT NULL,
      createdAt INTEGER NOT NULL, expiresAt INTEGER, dismissedAt INTEGER, conditionKey TEXT, UNIQUE (source, conditionKey)
    );
    CREATE TABLE IF NOT EXISTS updater_log_state (
      id INTEGER PRIMARY KEY CHECK (id = 1), resultKey TEXT NOT NULL
    );
  `);
  const insertLog = database.prepare('INSERT INTO module_logs(source, message, level, createdAt) VALUES (?, ?, ?, ?)');
  const trimLogs = database.prepare('DELETE FROM module_logs WHERE id <= (SELECT id FROM module_logs ORDER BY id DESC LIMIT 1 OFFSET 300)');
  const rememberUpdateResult = database.prepare(`
    INSERT INTO updater_log_state VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET resultKey = excluded.resultKey
    WHERE resultKey <> excluded.resultKey
  `);
  const insertEvent = database.prepare(`
    INSERT INTO module_events(source, message, lifetime, createdAt, expiresAt, conditionKey)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(source, conditionKey) DO NOTHING
  `);
  const prune = database.prepare('DELETE FROM module_events WHERE expiresAt <= ?');
  const listLogs = database.prepare('SELECT * FROM module_logs ORDER BY id DESC LIMIT 300');
  const listEvents = database.prepare(`
    SELECT id, source, message, lifetime, createdAt, dismissedAt FROM module_events
    WHERE expiresAt IS NULL OR expiresAt > ? ORDER BY dismissedAt IS NOT NULL, id DESC
  `);
  const dismissEvent = database.prepare('UPDATE module_events SET dismissedAt = ? WHERE id = ? AND dismissedAt IS NULL');
  const resolveEvent = database.prepare(`
    UPDATE module_events SET dismissedAt = COALESCE(dismissedAt, ?), conditionKey = NULL WHERE source = ? AND conditionKey = ?
  `);
  const clear = database.prepare('DELETE FROM module_events');

  function logger(source: ActivitySource) {
    return {
      log(level: LogLevel, message: string, createdAt = Date.now()) {
        insertLog.run(source, message, level, createdAt);
        trimLogs.run();
      },
      push(message: string, lifetime: EventLifetime, conditionKey?: string, createdAt = Date.now()) {
        const now = Date.now();
        prune.run(now);
        insertEvent.run(source, message, lifetime, createdAt, lifetime === 'momentary' ? now + 60_000 : null, conditionKey ?? null);
      },
      resolve(conditionKey: string) {
        resolveEvent.run(Date.now(), source, conditionKey);
      },
    };
  }

  return {
    logger,
    recordUpdateResult(key: string, level: LogLevel, message: string, createdAt: number) {
      database.exec('BEGIN IMMEDIATE');
      try {
        if (rememberUpdateResult.run(key).changes) {
          insertLog.run('system', message, level, createdAt);
          trimLogs.run();
        }
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
    snapshot() {
      const now = Date.now();
      return { logs: listLogs.all() as unknown as LogEntry[], events: listEvents.all(now) as unknown as ModuleEvent[] };
    },
    dismiss(id: number) { dismissEvent.run(Date.now(), id); },
    clearEvents() { clear.run(); },
  };
}

export type ModuleActivity = ReturnType<typeof openActivity>;

export function providerWarning(activity: ModuleActivity | undefined, source: ActivitySource) {
  const logger = activity?.logger(source);
  return (message: string) => {
    if (!logger) return console.warn(message);
    try { logger.log('warning', message); }
    catch { console.warn(message); }
  };
}

// Only expose controlled diagnostics. Fetch errors can contain private URLs.
export class ProviderError extends Error {}

export function failureDetail(error: unknown) {
  if (error instanceof ProviderError) return ' (' + error.message + ')';
  if (error instanceof Error && error.name === 'TimeoutError') return ' (timeout)';
  if (error instanceof SyntaxError) return ' (invalid response)';
  return '';
}
