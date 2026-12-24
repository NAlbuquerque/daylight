import type { DatabaseSync } from 'node:sqlite';
import type { CalendarReminder, TodayEvent } from '../../src/modules/today/events.ts';
import type { PersistentAlertMode } from '../../src/modules/today/settings.ts';
import { alarmMetadata } from './ical.ts';
import type { CalendarDay } from './source.ts';

export type AlertModes = Map<string, PersistentAlertMode>;

export function openReminders(database: DatabaseSync) {
  // A null title is an acknowledgement. Keep it through future refreshes of the
  // same occurrence, without retaining the household's event text.
  database.exec(`CREATE TABLE IF NOT EXISTS calendar_reminders (
    id TEXT PRIMARY KEY, calendar TEXT NOT NULL, title TEXT, startsAt TEXT NOT NULL,
    alertAt TEXT NOT NULL, marked INTEGER NOT NULL, ends INTEGER NOT NULL
  )`);
  const save = database.prepare(`INSERT INTO calendar_reminders VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = CASE WHEN title IS NULL THEN NULL ELSE excluded.title END,
      startsAt = excluded.startsAt, alertAt = excluded.alertAt, marked = excluded.marked, ends = excluded.ends
    WHERE (title IS NOT NULL AND title != excluded.title) OR startsAt != excluded.startsAt
      OR alertAt != excluded.alertAt OR marked != excluded.marked OR ends != excluded.ends`);
  const rows = database.prepare('SELECT id, calendar, marked, startsAt, ends, title IS NULL AS dismissed FROM calendar_reminders');
  const remove = database.prepare('DELETE FROM calendar_reminders WHERE id = ?');
  const active = database.prepare('SELECT id, calendar, title, startsAt, alertAt FROM calendar_reminders WHERE title IS NOT NULL');
  const acknowledge = database.prepare('UPDATE calendar_reminders SET title = NULL WHERE id = ? AND alertAt <= ?');

  function restrict(modes: AlertModes) {
    for (const row of rows.all()) {
      const mode = modes.get(String(row.calendar));
      if (mode !== 'all' && !(mode === 'marked' && row.marked)) remove.run(row.id);
    }
  }

  function reconcile(modes: AlertModes, day: CalendarDay, events: readonly TodayEvent[], unavailable: readonly string[]) {
    const seen = new Set<string>();
    database.exec('BEGIN IMMEDIATE');
    try {
      restrict(modes);
      for (const event of events) {
        const mode = modes.get(event.calendar);
        const meta = alarmMetadata.get(event);
        if (!event.alertAt || !meta || !(mode === 'all' || (mode === 'marked' && meta.marked))) continue;
        event.persistent = true;
        seen.add(meta.key);
        const end = event.endsAt ?? meta.startsAt;
        save.run(meta.key, event.calendar, event.title, meta.startsAt, event.alertAt, Number(meta.marked), Date.parse(end));
      }
      for (const row of rows.all()) {
        if (seen.has(String(row.id)) || unavailable.includes(String(row.calendar))) continue;
        const start = String(row.startsAt);
        // Absence only means removal inside a successfully refreshed range.
        const covered = start.length === 10 ? start >= day.date && start < day.endDate
          : Date.parse(start) >= day.start.getTime() && Date.parse(start) < day.end.getTime();
        if (row.dismissed ? Number(row.ends) < day.start.getTime() - 30 * 86400000 : covered) remove.run(row.id);
      }
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }

  return {
    restrict, reconcile,
    list: (): CalendarReminder[] => active.all().map(row => ({
      id: String(row.id), calendar: String(row.calendar), title: String(row.title),
      startsAt: String(row.startsAt), alertAt: String(row.alertAt),
    })),
    dismiss(id: string) { acknowledge.run(id, new Date().toISOString()); },
  };
}

export type ReminderStore = ReturnType<typeof openReminders>;
