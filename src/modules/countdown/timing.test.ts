import { expect, it } from 'vitest';
import { countdownDisplay, countdownWindow, countdownReading, nextCountdownChange } from './timing';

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

it.each([
  ['2026-12-21T11:30:00-05:00', '2026-12-25', 4, 12.5],
  ['2026-12-21T23:59:59-05:00', '2026-12-25', 4, 1 / 3600],
  ['2026-12-22T00:00:00-05:00', '2026-12-25', 3, 24],
  ['2026-03-08T00:00:00-05:00', '2026-03-10', 2, 23],
  ['2026-11-01T00:00:00-04:00', '2026-11-03', 2, 25],
])('counts local dates from %s to %s and schedules the next midnight', (now, date, days, hours) => {
  const zone = 'America/New_York';
  const { deadline } = countdownWindow(date, zone);
  expect(countdownDisplay(date, deadline, Date.parse(now), zone)).toEqual({
    reading: { unit: 'days', value: days }, delay: hours * 3_600_000,
  });
});

it('shows hours on Christmas Eve and preserves elapsed-time readings for timed events', () => {
  const zone = 'America/New_York';
  const now = Date.parse('2026-12-24T12:00:00-05:00');
  const deadline = countdownWindow('2026-12-25', zone).deadline;
  expect(countdownDisplay('2026-12-25', deadline, now, zone).reading).toEqual({ unit: 'hours', value: 12, remainder: 0 });
  const party = '2026-12-26T09:00:00-05:00';
  expect(countdownDisplay(party, Date.parse(party), now, zone).reading).toEqual({ unit: 'days', value: 1 });
});
