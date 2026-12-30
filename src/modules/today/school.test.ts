import { expect, it } from 'vitest';
import { schoolDays } from './school';

const events = [
  { startsAt: '2026-09-04', title: 'B Day' },
  { startsAt: '2026-09-07', title: 'No School - Holiday' },
  { startsAt: '2026-09-08', title: 'A Day - Early Dismissal (PLC)' },
  { startsAt: '2026-09-09', title: 'B-Day' },
];
it('skips weekends and closures when looking ahead and rolls forward in the evening', () => {
  const next = { date: '2026-09-08', label: 'A Day', early: true };
  expect(schoolDays(events, '2026-09-04', '2026-09-05', false)).toEqual([
    { date: '2026-09-04', label: 'B Day', early: false }, next,
  ]);
  expect(schoolDays(events, '2026-09-04', '2026-09-05', true)).toEqual([next]);
  expect(schoolDays(events, '2026-09-06', '2026-09-07', true)).toEqual([
    { date: '2026-09-07', label: 'No School', early: false }, next,
  ]);
});
it('prioritizes closure overrides and never guesses a letter', () => {
  const override = { startsAt: '2026-09-09', title: 'School closed' };
  expect(schoolDays([...events, override], '2026-09-09', '2026-09-10', false)).toEqual([
    { date: '2026-09-09', label: 'No School', early: false },
  ]);
  expect(schoolDays(events, '2026-09-09', '2026-09-10', true)).toEqual([]);
});
