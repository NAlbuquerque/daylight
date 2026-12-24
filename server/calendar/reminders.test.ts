import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { readICalendar } from './ical.ts';
import { openReminders, type AlertModes } from './reminders.ts';
import { calendarDay } from './source.ts';

const range = calendarDay('America/New_York', new Date('2025-11-01T15:00Z'), 0, 8);
const marked: AlertModes = new Map([['home', 'marked']]);
const alarm = ['BEGIN:VALARM', 'UID:apple-alarm', 'ACTION:DISPLAY', 'TRIGGER:-PT5H', 'END:VALARM'];
function series(notes = 'private text\\n  #StIcKy  ', extra: string[] = []) {
  return readICalendar([
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:provider-secret', 'SUMMARY:Recycling',
    'DESCRIPTION:' + notes, 'DTSTART;VALUE=DATE:20251102', 'RRULE:FREQ=DAILY;COUNT=2',
    ...alarm, 'BEGIN:VALARM', 'ACTION:AUDIO', 'TRIGGER:-PT1H', 'END:VALARM', 'END:VEVENT',
    ...extra, 'END:VCALENDAR',
  ].join('\r\n'), 'home', range);
}

it('keeps the first alarm per occurrence across DST, refreshes, outages and the end of the day', () => {
  const db = new DatabaseSync(':memory:');
  const store = openReminders(db);
  const events = series();
  store.reconcile(marked, range, events, []);
  expect(JSON.stringify(events)).not.toMatch(/provider-secret|private text|sticky/i);
  expect(events.map(event => event.persistent)).toEqual([true, true]);
  expect(store.list().map(item => item.alertAt).sort()).toEqual(['2025-11-01T23:00:00.000Z', '2025-11-03T00:00:00.000Z']);
  const [first, second] = store.list().sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  expect(first.id).not.toBe(second.id);
  store.dismiss(first.id);
  store.dismiss(first.id);
  store.reconcile(marked, range, series(), []);
  store.reconcile(marked, range, [], ['home']);
  store.reconcile(marked, calendarDay(range.timeZone, new Date('2025-11-09T15:00Z')), [], []);
  expect(openReminders(db).list()).toEqual([second]);
  store.restrict(new Map());
  expect(store.list()).toEqual([]);
  db.close();
});

it('updates a moved occurrence by original date, removes confirmed cancellations and respects per-event notes', () => {
  const db = new DatabaseSync(':memory:');
  const store = openReminders(db);
  store.reconcile(marked, range, series(), []);
  const original = store.list().find(row => row.startsAt === '2025-11-02')!;
  const override = [
    'BEGIN:VEVENT', 'UID:provider-secret', 'RECURRENCE-ID;VALUE=DATE:20251102',
    'DTSTART;VALUE=DATE:20251105', 'SUMMARY:Moved', ...alarm, 'END:VEVENT',
  ];
  store.reconcile(marked, range, series(undefined, override), []);
  expect(store.list()).toContainEqual(expect.objectContaining({ id: original.id, title: 'Moved', startsAt: '2025-11-05' }));
  store.dismiss(original.id);
  store.reconcile(marked, range, series(), []);
  expect(store.list()).toHaveLength(1);
  store.reconcile(marked, range, series('not #sticky'), []);
  expect(store.list()).toEqual([]);
  store.reconcile(new Map([['home', 'all']]), range, series('not #sticky'), []);
  expect(store.list()).toHaveLength(1);
  store.reconcile(marked, range, [], []);
  expect(store.list()).toEqual([]);
  db.close();
});
