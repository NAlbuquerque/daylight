import { describe, expect, it } from 'vitest';
import { formatClock, formatTemperature, formatTime } from './format';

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
