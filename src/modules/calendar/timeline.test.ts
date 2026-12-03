import { Temporal } from 'temporal-polyfill';
import { expect, it } from 'vitest';
import type { TodayEvent } from '../today/events';
import { sampleCalendars } from '../today/events';
import { eventsByDay } from './eventsByDay';
import { allDaySpans, timedGroups, timelineHours } from './timeline';

const timeZone = 'America/New_York';
const first = Temporal.PlainDate.from('2026-12-02');

function appointment(id: string, startsAt: string, endsAt?: string): TodayEvent {
  return { id, calendar: 'family', title: id, startsAt, endsAt };
}

it('allocates overlapping timed events to separate columns and reuses released columns', () => {
  const groups = timedGroups([
    appointment('long', '2026-12-02T14:00:00Z', '2026-12-02T16:00:00Z'),
    appointment('short', '2026-12-02T14:05:00Z', '2026-12-02T14:10:00Z'),
    appointment('next', '2026-12-02T15:00:00Z', '2026-12-02T15:50:00Z'),
    appointment('later', '2026-12-02T16:00:00Z', '2026-12-02T17:00:00Z'),
  ], first, timeZone);
  expect(groups).toHaveLength(2);
  expect(groups[0]).toMatchObject({ start: 540, end: 660, columns: 2, slots: [
    { event: { id: 'long' }, column: 0 }, { event: { id: 'short' }, column: 1, start: 545, end: 590 },
    { event: { id: 'next' }, column: 1 },
  ] });
  expect(groups[1]).toMatchObject({ start: 660, end: 720, columns: 1 });
});

it('extends the hours for late appointments and keeps overnight events on both local days', () => {
  const tomorrow = first.add({ days: 1 });
  const night = appointment('overnight', '2026-12-03T04:50:00Z', '2026-12-03T06:15:00Z');
  const days = eventsByDay(first, tomorrow.add({ days: 1 }), timeZone, [night], sampleCalendars);
  const before = timedGroups(days.get(first.toString()) ?? [], first, timeZone);
  const after = timedGroups(days.get(tomorrow.toString()) ?? [], tomorrow, timeZone);
  expect(before[0]).toMatchObject({ start: 1395, end: 1440 });
  expect(after[0]).toMatchObject({ start: 0, end: 75 });
  expect(timelineHours([...before, ...after])).toEqual({ start: 0, end: 24 });
});

it('clips an all-day span to the visible dates and packs overlaps into separate rows', () => {
  const dates = Array.from({ length: 3 }, (_, index) => first.add({ days: index }));
  const events = [
    { ...appointment('trip', '2026-12-01', '2026-12-04'), allDay: true },
    { ...appointment('deadline', '2026-12-03'), allDay: true },
    { ...appointment('next', '2026-12-04', '2026-12-07'), allDay: true },
  ];
  const days = eventsByDay(first, first.add({ days: 3 }), timeZone, events, sampleCalendars);
  expect(allDaySpans(dates, days)).toMatchObject([
    { event: { id: 'trip' }, start: 0, end: 2, row: 1 },
    { event: { id: 'deadline' }, start: 1, end: 2, row: 2 },
    { event: { id: 'next' }, start: 2, end: 3, row: 1 },
  ]);
});
