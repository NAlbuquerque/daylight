import { expect, it } from 'vitest';
import { defaultScreenSaver, isScreenSaverSettings } from '../domain/screenSaver';
import { defaultTodaySettings } from '../modules/today/settings';
import { sampleCalendars } from '../modules/today/events';
import { clockEvents, type ClockAgenda } from './clockAgenda';

it('allows the clock without photos and keeps other styles validated', () => {
  const clock = { ...defaultScreenSaver, enabled: true, style: 'clock' };
  expect(isScreenSaverSettings(clock)).toBe(true);
  expect(isScreenSaverSettings({ ...clock, style: 'photos' })).toBe(false);
  expect(isScreenSaverSettings({ ...clock, style: 'unknown' })).toBe(false);
});

it('shows the next three visible events across local midnight, including all-day dates', () => {
  const now = new Date('2026-12-18T03:00:00Z');
  const event = (id: string, startsAt: string) => ({ id, startsAt, calendar: 'family', title: id });
  const agenda: ClockAgenda = {
    settings: { ...defaultTodaySettings, calendars: ['family'] },
    calendar: {
      calendars: [...sampleCalendars],
      data: { status: 'ready', events: [
        event('past', '2026-12-18T02:00:00Z'),
        { ...event('hidden', '2026-12-18T03:30:00Z'), calendar: 'school' },
        event('tonight', '2026-12-18T04:00:00Z'),
      ] },
      week: { fromDate: '2026-12-18', events: [
        { ...event('later', '2026-12-20'), allDay: true },
        { ...event('birthday', '2026-12-18'), allDay: true },
        event('morning', '2026-12-18T14:00:00Z'),
      ] },
    },
  };
  const events = clockEvents(agenda, now, 'America/New_York');
  expect(events.map(({ event, tomorrow }) => [event.id, tomorrow])).toEqual([
    ['tonight', false], ['birthday', true], ['morning', true],
  ]);
  agenda.calendar.data = { status: 'wall-only' };
  expect(clockEvents(agenda, now, 'America/New_York')).toEqual([]);
});
