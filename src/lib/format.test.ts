import { describe, expect, it } from 'vitest';
import { formatGreeting, formatClock, formatTemperature, formatTime, weatherHandoff } from './format';

const preferences = { locale: 'en-US', temperatureUnit: 'F' as const, timeFormat: '12h' as const, timeZone: 'America/New_York' };

describe('regional formatters', () => {
  it('uses Fahrenheit by default', () => expect(formatTemperature(13, preferences)).toBe('55°'));
  it('uses the selected time format', () => expect(formatTime(new Date('2026-12-06T07:42:00-05:00'), preferences)).toBe('7:42 AM'));
  it('formats the clock and date in the same time zone', () => {
    const instant = new Date('2026-12-06T04:42:00Z');
    expect(formatClock(instant, preferences)).toMatchObject({
      time: '11:42', period: 'PM', date: 'Saturday, December 5',
    });
    expect(formatClock(instant, { ...preferences, timeFormat: '24h', timeZone: 'UTC' }))
      .toMatchObject({ time: '04:42', period: undefined, date: 'Sunday, December 6' });
  });
});

it('chooses the weather greeting using the dashboard time zone', () => {
  const date = new Date('2026-11-29T21:43:00Z');
  expect(formatGreeting(date, 'America/New_York')).toBe('Good afternoon');
  expect(formatGreeting(date, 'Europe/London')).toBe('Good evening');
  expect(formatGreeting(date, 'Pacific/Honolulu')).toBe('Good morning');
});

it('slides the forecast over the evening in the configured time zone', () => {
  const at = (hour: string) => weatherHandoff(new Date(`2026-11-29T${hour}-05:00`), 'America/New_York');
  expect([at('16:59:00'), at('18:00:00'), at('19:30:00'), at('22:00:00')]).toEqual([0, 0.2, 0.5, 1]);
});
