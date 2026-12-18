import { expect, it } from 'vitest';
import { BoxingTouches, fight, initialFight, type Hand, type Height } from './boxing';

it('locks to the starting side and throws once per swipe', () => {
  const touches = new BoxingTouches();
  touches.start(1, 'left', 100, 100);
  touches.start(2, 'right', 300, 100);
  expect(touches.guarding).toBe(false);
  expect(touches.move(1, 110, 98, 30)).toBeUndefined();
  expect(touches.move(1, 280, 105, 30)).toEqual({ hand: 'left', height: 'mid' });
  expect(touches.move(1, 280, 190, 30)).toBeUndefined();
  expect(touches.move(2, 298, 150, 30)).toEqual({ hand: 'right', height: 'low' });
});

it.each(['left', 'right'] as const)('blocks with two fingers on the %s without punching on release', hand => {
  const touches = new BoxingTouches();
  touches.start(1, hand, 100, 100);
  touches.start(2, hand, 120, 130);
  expect(touches.guarding).toBe(true);
  touches.end(2);
  expect(touches.guarding).toBe(false);
  expect(touches.move(1, 100, 15, 30)).toBeUndefined();
  touches.clear();
  expect(touches.move(2, 120, 30, 30)).toBeUndefined();
});

const punch = (hand: Hand, height: Height, time: number) => ({ type: 'punch' as const, hand, height, time });

it('punishes repeated heights and spends a full meter on synchronized uppercuts', () => {
  const first = fight(initialFight, punch('left', 'high', 0));
  expect(first.phase).toBe('idle');
  const second = fight(first, punch('right', 'high', 300));
  expect(second.pulse).toBe(first.pulse);
  const special = fight({ ...second, power: 100 }, punch('left', 'high', 340));
  expect(special).toMatchObject({ power: 0, pulse: 65, impact: 'super' });
});

it('samples guard at impact and rewards a counter after release', () => {
  const windup = { ...initialFight, phase: 'windup' as const };
  expect(fight(windup, { type: 'advance' }).you).toBe(84);
  const strike = fight({ ...windup, guard: true }, { type: 'advance' });
  expect(strike).toMatchObject({ you: 100, power: 30 });
  const counter = fight({ ...strike, guard: false }, { type: 'advance' });
  expect(fight(counter, punch('right', 'low', 300)).pulse).toBe(88);
});

it('allows simultaneous opposite hands with separate cooldowns', () => {
  const left = fight(initialFight, punch('left', 'high', 0));
  const both = fight(left, punch('right', 'low', 0));
  expect(both.pulse).toBe(90);
  expect(fight(both, punch('left', 'mid', 100))).toBe(both);
  expect(fight(both, punch('left', 'mid', 350)).pulse).toBe(85);
});
