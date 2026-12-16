import { expect, it } from 'vitest';
import { aim, cups, judgeToss, origin } from './cupToss';

it('shows the same direction at different powers without revealing range', () => {
  const short = aim(-20, 80);
  const long = aim(-40, 160);
  expect(short.guide).toEqual(long.guide);
  expect(long.power).toBeCloseTo(short.power * 2);
  expect(long.guide.y).toBeGreaterThan(cups[9].y + 60);
  expect(aim(0, 400).power).toBe(1);
});

it('allows every cup to be cleared with keyboard-sized pull increments', () => {
  cups.forEach((cup, index) => {
    const shot = aim(Math.round((origin.x - cup.x) / 12) * 5, Math.round((origin.y - cup.y) / 12) * 5);
    expect(shot.ready).toBe(true);
    expect(judgeToss(shot.target, []).hit).toBe(index);
  });
});

it('distinguishes clean shots, rim shots and empty positions along the same line', () => {
  expect(judgeToss(aim(0, 80).target, [])).toEqual({ hit: 9, rim: false });
  expect(judgeToss(aim(0, 90).target, [])).toEqual({ hit: -1, rim: true });
  expect(judgeToss(aim(0, 80).target, [9])).toEqual({ hit: -1, rim: false });
});
