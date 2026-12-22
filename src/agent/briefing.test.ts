import { expect, it } from 'vitest';
import { Temporal } from 'temporal-polyfill';
import { defaultConfiguration } from '../domain/dashboard';
import { sampleCalendars } from '../modules/today/events';
import { defaultTodaySettings } from '../modules/today/settings';
import { todayBriefing, type BriefingSources } from './briefing';

const now = new Date('2026-07-04T00:00:00Z');
const event = { id: '1', calendar: 'family', title: 'Practice', startsAt: '2026-07-04T01:00:00Z',
  detail: 'private', location: 'private', family: [{ name: 'private' }] };
const sources: BriefingSources = {
  preferences: { ...defaultConfiguration.regionalPreferences, timeZone: 'America/New_York', locale: 'en-US', temperatureUnit: 'F' },
  settings: { ...defaultTodaySettings, calendars: ['family', 'sports'] },
  calendar: { calendars: [...sampleCalendars], data: { status: 'ready', unavailable: ['sports'], events: [
    event, { ...event, calendar: 'sports', title: 'stale' }, { ...event, calendar: 'school', title: 'hidden' },
    { ...event, startsAt: '2026-07-04T04:00:00Z', title: 'tomorrow' },
  ] } },
  weather: { status: 'ready', condition: 'rain', current: 20, high: 30, low: 15,
    station: { hourly: [{ time: now.getTime(), precipitation: 80 }, { time: now.getTime() + 4 * 3600000, precipitation: 99 }] } },
  meals: { days: [{ date: Temporal.PlainDate.from('2026-07-03'), Dinner: ['Tacos'], Breakfast: [], Lunch: [] }] },
};

it('uses the wall date and only shares relevant, fresh fields', () => {
  const { lines, hourly } = todayBriefing(now, sources);
  const text = lines.join(' ');
  expect(text).toContain('July 3');
  expect(text).toContain('Practice');
  expect(text).toContain('Dinner · Tacos');
  expect(text).toContain('86°F');
  expect(text).not.toMatch(/private|stale|hidden|tomorrow/);
  expect(hourly).toHaveLength(1);
  expect(hourly[0]).toMatchObject({ precipitation: 80, current: true, temperature: undefined });
  expect(hourly[0].line).toContain('80% chance of precipitation');
});

it('omits stale sources and keeps the same revision between minute ticks', () => {
  expect(todayBriefing(new Date(now.getTime() + 60000), sources).revision).toEqual(todayBriefing(now, sources).revision);
  const stale = todayBriefing(now, { ...sources, calendar: { ...sources.calendar!, refreshFailed: true },
    weather: { ...sources.weather!, forecastStale: true }, meals: { days: [], stale: true } });
  expect(stale.lines).toHaveLength(1);
  expect(stale.hourly).toHaveLength(0);
});

it('uses four wall-time windows, including on a daylight saving transition, and stays local before six', () => {
  // New York switches to daylight saving time early on March 8.
  const key = (iso: string) => todayBriefing(new Date(iso), sources).revision;
  expect(key('2026-03-08T09:59Z')).toBe('');
  const morning = key('2026-03-08T10:00Z');
  const noon = key('2026-03-08T16:00Z');
  const afternoon = key('2026-03-08T20:00Z');
  const evening = key('2026-03-09T00:00Z');
  expect(new Set([morning, noon, afternoon, evening, '']).size).toBe(5);
  expect(key('2026-03-08T15:59Z')).toBe(morning);
  expect(key('2026-03-08T19:59Z')).toBe(noon);
  expect(key('2026-03-08T23:59Z')).toBe(afternoon);
  expect(key('2026-03-09T03:59Z')).toBe(evening);
  expect(key('2026-03-09T04:00Z')).toBe('');
  expect(key('2026-03-09T10:00Z')).not.toBe(morning);
});

it('distinguishes edits from normal appointment progress, hourly changes and countdown expiry', () => {
  const initial = todayBriefing(now, sources);
  const later = todayBriefing(new Date('2026-07-04T02:00Z'), {
    ...sources, weather: { status: 'ready', condition: 'cloudy', current: 19, high: 29, low: 14 },
    countdowns: [{ deadline: Date.parse('2026-07-04T03:00Z'), event: { title: 'Bedtime' } }],
  });
  expect(later.lines.join()).not.toContain('Practice');
  expect(later.revision).toBe(initial.revision);
  for (const events of [[], [{ ...event, title: 'Rehearsal' }], [{ ...event, startsAt: '2026-07-04T02:15Z' }]]) {
    const calendar = { calendars: [...sampleCalendars], data: { status: 'ready' as const, events } };
    expect(todayBriefing(now, { ...sources, calendar }).revision).not.toBe(initial.revision);
  }
  const meals = { days: [{ date: Temporal.PlainDate.from('2026-07-03'), Dinner: ['Pizza'], Breakfast: [], Lunch: [] }] };
  expect(todayBriefing(now, { ...sources, meals }).revision).not.toBe(initial.revision);
});

it('refreshes for weather hazards and ignores minor alerts and expired warnings', () => {
  const original = todayBriefing(now, sources).revision;
  const forecast = { status: 'ready', condition: 'rain', current: 20, high: 30, low: 10 } as const;
  const warning = { id: '1', event: 'Flood warning', severity: 'Severe' } as const;
  const key = (weather: BriefingSources['weather']) => todayBriefing(now, { ...sources, weather }).revision;
  expect(key({ ...forecast, alerts: [{ ...warning, severity: 'Minor' }] })).toBe(original);
  expect(key({ ...forecast, alerts: [{ ...warning, endsAt: now.getTime() }] })).toBe(original);
  expect(key({ ...forecast, alerts: [warning] })).not.toBe(original);
  expect(key({ ...forecast, high: 35 })).not.toBe(original);
  expect(key({ ...forecast, low: 0 })).not.toBe(original);
  expect(key({ ...forecast, condition: 'snow' })).not.toBe(original);
  expect(key({ ...forecast, condition: 'storm' })).not.toBe(original);
});
