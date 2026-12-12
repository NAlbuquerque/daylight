import { expect, it } from 'vitest';
import { countdownWindow, countdownReading, nextCountdownChange } from './timing';

it.each([
  [86_400_000, { unit: 'days', value: 1 }, 1000],
  [86_399_000, { unit: 'hours', value: 23, remainder: 59 }, 60_000],
  [3_600_000, { unit: 'hours', value: 1, remainder: 0 }, 1000],
  [3_599_000, { unit: 'minutes', value: 59, remainder: 59 }, 1000],
  [60_000, { unit: 'minutes', value: 1, remainder: 0 }, 1000],
  [59_000, { unit: 'seconds', value: 59 }, 1000],
  [200, { unit: 'seconds', value: 1 }, 200],
])('shows the expected reading at %i ms and waits until it changes', (remaining, reading, delay) => {
  expect(countdownReading(remaining)).toEqual(reading);
  expect(nextCountdownChange(remaining)).toBe(delay);
});

it('uses local midnight for all-day events and the given instant for timed events', () => {
  expect(countdownWindow('2026-11-01', 'America/New_York').deadline).toBe(Date.parse('2026-11-01T04:00:00Z'));
  expect(countdownWindow('2026-11-02', 'America/New_York').deadline).toBe(Date.parse('2026-11-02T05:00:00Z'));
  expect(countdownWindow('2026-11-02T10:30:00-05:00', 'Europe/Lisbon').deadline).toBe(Date.parse('2026-11-02T15:30:00Z'));
});

it('keeps birthdays through the next local midnight, including a 25-hour fall-back day', () => {
  const timeZone = 'America/New_York';
  const expiresAt = Date.parse('2026-11-02T05:00:00Z');
  expect(countdownWindow('2026-11-01', timeZone, 'Birthday')).toEqual({
    deadline: Date.parse('2026-11-01T04:00:00Z'), expiresAt,
  });
  const startsAt = '2026-11-01T15:00:00Z';
  expect(countdownWindow(startsAt, timeZone, 'Birthday')).toEqual({ deadline: Date.parse(startsAt), expiresAt });
  expect(countdownWindow(startsAt, timeZone)).toEqual({ deadline: Date.parse(startsAt), expiresAt: Date.parse(startsAt) });
});
