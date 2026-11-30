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
  `);
  const insertLog = database.prepare('INSERT INTO module_logs(source, message, level, createdAt) VALUES (?, ?, ?, ?)');
  const trimLogs = database.prepare('DELETE FROM module_logs WHERE id <= (SELECT id FROM module_logs ORDER BY id DESC LIMIT 1 OFFSET 300)');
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
      log(level: LogLevel, message: string) {
        insertLog.run(source, message, level, Date.now());
        trimLogs.run();
      },
      push(message: string, lifetime: EventLifetime, conditionKey?: string) {
        const now = Date.now();
        prune.run(now);
        insertEvent.run(source, message, lifetime, now, lifetime === 'momentary' ? now + 60_000 : null, conditionKey ?? null);
      },
      resolve(conditionKey: string) {
        resolveEvent.run(Date.now(), source, conditionKey);
      },
    };
  }

  return {
    logger,
    snapshot() {
      const now = Date.now();
      return { logs: listLogs.all() as unknown as LogEntry[], events: listEvents.all(now) as unknown as ModuleEvent[] };
    },
    dismiss(id: number) { dismissEvent.run(Date.now(), id); },
    clearEvents() { clear.run(); },
  };
}

export type ModuleActivity = ReturnType<typeof openActivity>;
