import { expect, it } from 'vitest';
import { partyClock, partyMidnight, partyThemes } from './party';

it('counts down in the configured time zone, using the selected theme date', () => {
  const target = Date.parse('2027-01-01T05:00:00Z');
  const theme = partyThemes['nye-2027'];
  expect(partyMidnight(theme, 'America/New_York')).toBe(target);
  expect(partyMidnight(theme, 'Europe/Lisbon')).toBe(Date.parse('2027-01-01T00:00:00Z'));
  expect(partyMidnight({ ...theme, countdownDate: undefined }, 'UTC')).toBeUndefined();
  expect(partyClock(target, target - 60001)).toMatchObject({ phase: 'party', time: '00:01:01' });
  expect(partyClock(target, target - 60000)).toMatchObject({ phase: 'countdown', seconds: 60 });
  expect(partyClock(target, target - 1).seconds).toBe(1);
  expect(partyClock(target, target).phase).toBe('toast');
  expect(partyClock(target, target + 30000).phase).toBe('after');
});
