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

it.each([0, 3])('gives the tall tile all eligible upcoming rows with %i events today', (todayCount) => {
  const event = { calendar: 'family', title: 'Event', startsAt: '2026-12-06T12:00:00-05:00' };
  const today = { status: 'ready' as const, events: Array.from({ length: todayCount }, (_, index) => ({ ...event, id: `today-${index}` })) };
  const week = { fromDate: '2026-12-07', events: [
    { ...event, id: 'later', startsAt: '2026-12-10T17:00:00-05:00' },
    { ...event, id: 'tomorrow', startsAt: '2026-12-07T12:00:00-05:00' },
    { ...event, id: 'tomorrow-night', startsAt: '2026-12-07T17:00:00-05:00' },
    { ...event, id: 'sooner', startsAt: '2026-12-08T17:00:00-05:00' },
    { ...event, id: 'hidden', calendar: 'school', startsAt: '2026-12-09T12:00:00-05:00' },
  ] };
  expect(agendaLookAhead(new Date(event.startsAt), 'America/New_York', today, week,
    { ...defaultTodaySettings, calendars: ['family'], eventLimit: 1 }, sampleCalendars, true)).toMatchObject({
    tomorrow: [{ id: 'tomorrow' }, { id: 'tomorrow-night' }],
    preview: [{ event: { id: 'sooner' } }, { event: { id: 'later' } }],
    count: 2,
  });
});
