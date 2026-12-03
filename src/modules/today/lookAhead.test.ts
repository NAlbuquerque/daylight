import { expect, it } from 'vitest';
import { sampleCalendars } from './events';
import { agendaLookAhead } from './lookAhead';
import { defaultTodaySettings } from './settings';

it('groups upcoming events by local day, keeps tonight, and counts events beyond tomorrow', () => {
  const event = { id: 'early', calendar: 'family', title: 'Dinner', startsAt: '2026-12-07T00:00:00Z' };
  const today = { status: 'ready' as const, events: [
    { ...event, startsAt: '2026-12-06T18:00:00Z' },
    { ...event, id: 'tonight' },
  ] };
  const week = { fromDate: '2026-12-07', events: [
    { ...event, id: 'same-title-today', startsAt: '2026-12-07T00:30:00Z' },
    { ...event, id: 'tomorrow', allDay: true, startsAt: '2026-12-07' },
    { ...event, id: 'tomorrow-late', startsAt: '2026-12-08T01:00:00Z' },
    { ...event, id: 'later', startsAt: '2026-12-10T01:00:00Z' },
    { ...event, id: 'hidden', calendar: 'school', startsAt: '2026-12-07T14:00:00Z' },
  ] };
  const lookAhead = (time: string) => agendaLookAhead(new Date(time), 'America/New_York', today, week,
    { ...defaultTodaySettings, calendars: ['family'], eventLimit: 1 }, sampleCalendars);
  expect(lookAhead('2026-12-06T22:59:00Z')).toMatchObject({
    evening: false, tomorrow: [{ id: 'tomorrow' }], preview: [],
  });
  expect(lookAhead('2026-12-06T23:00:00Z')).toMatchObject({
    evening: true, tomorrowDate: '2026-12-07', count: 1, tomorrow: [{ id: 'tomorrow' }], tonight: [{ id: 'tonight' }],
    preview: [{ day: '2026-12-09', event: { id: 'later' } }],
  });
  expect(agendaLookAhead(new Date('2026-12-06T22:59:00Z'), 'America/New_York',
    { ...today, events: [...today.events, { ...event, id: 'third' }] }, week,
    { ...defaultTodaySettings, calendars: ['family'], eventLimit: 1 }, sampleCalendars)?.preview).toEqual([]);
  expect(lookAhead('2026-12-07T05:00:00Z')).toBeUndefined();
});
