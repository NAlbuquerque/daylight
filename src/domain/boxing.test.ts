import { expect, it } from 'vitest';
import { attacks, BoxingTouches, fight, initialFight, type Hand, type Height } from './boxing';

it('locks to the starting side and throws once per swipe', () => {
  const touches = new BoxingTouches();
  touches.start(1, 'left', 100, 100);
  touches.start(2, 'right', 300, 100);
  expect(touches.guard).toBeNull();
  expect(touches.move(1, 110, 98, 30)).toBeUndefined();
  expect(touches.move(1, 280, 105, 30)).toEqual({ hand: 'left', height: 'mid' });
  expect(touches.move(1, 280, 190, 30)).toBeUndefined();
  expect(touches.move(2, 298, 150, 30)).toEqual({ hand: 'right', height: 'low' });
});

it.each(['left', 'right'] as const)('blocks with two fingers on the %s without punching on release', hand => {
  const touches = new BoxingTouches();
  touches.start(1, hand, 100, 100);
  touches.start(2, hand, 120, 130);
  expect(touches.guard).toEqual({ hand, height: 'mid' });
  for (const [dy, height] of [[-50, 'high'], [50, 'low'], [0, 'mid']] as const) {
    touches.move(1, 100, 100 + dy, 30);
    touches.move(2, 120, 130 + dy, 30);
    expect(touches.guard).toEqual({ hand, height });
  }
  touches.end(2);
  expect(touches.guard).toBeNull();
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
  expect(fight(windup, { type: 'advance', time: 0 }).you).toBe(84);
  const strike = fight({ ...windup, guard: { hand: 'left', height: 'mid' } }, { type: 'advance', time: 0 });
  expect(strike).toMatchObject({ you: 97, power: 12 });
  const counter = fight({ ...strike, guard: null }, { type: 'advance', time: 0 });
  expect(fight(counter, punch('right', 'low', 300)).pulse).toBe(92);
});

it('allows simultaneous opposite hands with separate cooldowns', () => {
  const left = fight(initialFight, punch('left', 'high', 0));
  const both = fight(left, punch('right', 'low', 0));
  expect(both.pulse).toBe(90);
  expect(fight(both, punch('left', 'mid', 100))).toBe(both);
  expect(fight(both, punch('left', 'mid', 350)).pulse).toBe(85);
});

it('keeps side body shots separate from center ducks and outward sways', () => {
  const touches = new BoxingTouches();
  touches.start(1, 'left', 200, 100, true);
  expect(touches.move(1, 202, 170, 30)).toEqual({ dodge: 'duck' });
  touches.end(1);
  for (const hand of ['left', 'right'] as const) {
    touches.start(1, hand, 200, 100);
    expect(touches.move(1, hand === 'left' ? 150 : 250, 98, 30)).toEqual({ dodge: hand });
    touches.end(1);
  }
});

it('breaks a windup on a clean hit but lets a deflected attack through', () => {
  const first = fight(initialFight, punch('left', 'high', 0));
  const windup = fight(first, { type: 'advance', time: 1250 });
  const deflected = fight(windup, punch('right', 'high', 1300));
  expect(deflected).toMatchObject({ phase: 'windup', impact: 'deflected' });
  expect(fight(deflected, { type: 'advance', time: 2070 }).you).toBe(84);
  const interrupted = fight(windup, punch('right', 'mid', 1600));
  expect(interrupted.phase).toBe('stagger');
  expect(fight(interrupted, { type: 'advance', time: 2320 })).toMatchObject({ phase: 'windup', attack: 1, you: 100 });
});

it.each([
  [0, 'left', true], [0, 'right', true], [1, 'duck', true], [1, 'left', false],
  [2, 'duck', false], [2, 'right', true],
] as const)('resolves attack %i against %s at impact', (attack, direction, dodged) => {
  const dodge = fight({ ...initialFight, phase: 'windup', attack }, { type: 'dodge', direction, time: 460 });
  const strike = fight(dodge, { type: 'advance', time: 820 });
  expect(strike).toMatchObject({ dodged, you: dodged ? 100 : 84, power: dodged ? 40 : 0 });
  const counter = fight(strike, { type: 'advance', time: 1080 });
  expect(fight(counter, punch('right', 'mid', 1120)).pulse).toBe(dodged ? 88 : 95);
  expect(fight(dodge, { type: 'advance', time: 1100 }).you).toBe(84);
});

it('makes Pulse cover after a flurry and lets the player land again after recovery', () => {
  let state = fight(initialFight, punch('left', 'high', 0));
  state = fight(state, punch('right', 'mid', 210));
  state = fight(state, punch('left', 'low', 420));
  state = fight(state, punch('right', 'high', 680));
  expect(state).toMatchObject({ pulse: 85, impact: 'deflected' });
  expect(fight(state, punch('left', 'low', 1530)).pulse).toBe(80);
});

it('only reduces damage for the matching side and height across all six attacks', () => {
  expect(new Set(attacks.map(a => a.hand + a.height)).size).toBe(6);
  for (const [attack, incoming] of attacks.entries()) {
    for (const { hand, height } of attacks) {
      const state = { ...initialFight, phase: 'windup' as const, attack, guard: { hand, height } };
      const blocked = incoming.hand === hand && incoming.height === height;
      expect(fight(state, { type: 'advance', time: 1000 })).toMatchObject({
        blocked, you: blocked ? 97 : 84, power: blocked ? 12 : 0,
      });
    }
  }
});

it('allows a center swipe in either direction without punching', () => {
  const touches = new BoxingTouches();
  for (const end of [100, 300]) {
    touches.start(1, 'left', 195, 120, true);
    expect(touches.move(1, end, 120, 30)).toEqual({ dodge: end === 100 ? 'left' : 'right' });
    touches.end(1);
  }
});
