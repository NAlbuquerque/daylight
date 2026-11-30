import { Temporal } from 'temporal-polyfill';
import { expect, it } from 'vitest';
import { sampleCalendars } from '../today/events';
import { eventsByDay } from './eventsByDay';

it('groups visible events into local days and honors exclusive end dates', () => {
  const events = eventsByDay(Temporal.PlainDate.from('2026-12-01'), Temporal.PlainDate.from('2026-12-08'), 'America/New_York', [
    { id: 'trip', calendar: 'family', title: 'Trip', allDay: true, startsAt: '2026-11-30', endsAt: '2026-12-03' },
    { id: 'late', calendar: 'family', title: 'Late event', startsAt: '2026-12-04T03:00:00Z', endsAt: '2026-12-04T05:00:00Z' },
    { id: 'hidden', calendar: 'school', title: 'Hidden', startsAt: '2026-12-04T15:00:00Z' },
  ], sampleCalendars.filter(({ id }) => id === 'family'));
  expect([...events].map(([day, items]) => [day, items.map(({ id }) => id)])).toEqual([
    ['2026-12-01', ['trip']], ['2026-12-02', ['trip']], ['2026-12-03', ['late']],
  ]);
});
