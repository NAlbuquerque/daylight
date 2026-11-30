import { expect, it } from 'vitest';
import { sampleCalendars } from './events';
import { agendaLookAhead } from './lookAhead';
import { defaultTodaySettings } from './settings';

it('switches at 6 PM locally, keeps tonight, and counts enabled events before applying the display limit', () => {
  const event = { id: 'early', calendar: 'family', title: 'Dinner', startsAt: '2026-12-07T00:00:00Z' };
  const today = { status: 'ready' as const, events: [
    { ...event, startsAt: '2026-12-06T18:00:00Z' },
    { ...event, id: 'tonight' },
  ] };
  const week = { fromDate: '2026-12-07', events: [
    { ...event, id: 'tomorrow', allDay: true, startsAt: '2026-12-07' },
    { ...event, id: 'tomorrow-late', startsAt: '2026-12-08T01:00:00Z' },
    { ...event, id: 'later', startsAt: '2026-12-10T01:00:00Z' },
    { ...event, id: 'hidden', calendar: 'school', startsAt: '2026-12-07T14:00:00Z' },
  ] };
  const lookAhead = (time: string) => agendaLookAhead(new Date(time), 'America/New_York', today, week,
    { ...defaultTodaySettings, calendars: ['family'], eventLimit: 1 }, sampleCalendars);
  expect(lookAhead('2026-12-06T22:59:00Z')?.evening).toBe(false);
  expect(lookAhead('2026-12-06T23:00:00Z')).toMatchObject({
    evening: true, count: 3, tomorrow: [{ id: 'tomorrow' }], tonight: [{ id: 'tonight' }],
  });
  expect(lookAhead('2026-12-07T05:00:00Z')).toBeUndefined();
});
