import { describe, expect, it } from 'vitest';
import { drop, flickVelocity, heldPuck, pocketsForRound, radius, resolvePocket, rest, swingPuck, width } from './plinko';

describe('Plinko', () => {
  it('moves one Joker per round after three complete rounds in either mode', () => {
    for (const mode of ['Party', 'Points'] as const) {
      const initial = pocketsForRound(mode, 3);
      expect(initial).not.toContain('Joker');
      const fourth = pocketsForRound(mode, 4);
      const fifth = pocketsForRound(mode, 5);
      expect(fourth.filter(slot => slot === 'Joker')).toHaveLength(1);
      expect(fifth).toContain('Joker');
      expect(fifth[fourth.indexOf('Joker')]).toBe(initial[fourth.indexOf('Joker')]);
    }
  });

  it('awards the displayed values and applies shields and score limits to the Joker', () => {
    const score = { points: 3, shield: false };
    for (const slot of pocketsForRound('Points', 1)) {
      expect(resolvePocket(score, slot, .5)).toMatchObject({ delta: slot, message: '' });
    }
    expect([.1, .5, .9].map(roll => resolvePocket(score, 'Joker', roll).delta)).toEqual([-2, 2, 4]);
    expect(resolvePocket({ points: 1, shield: false }, 'Joker', .1).points).toBe(0);
    expect(resolvePocket({ ...score, shield: true }, 'Joker', .1)).toMatchObject({ points: 3, shield: false });
  });

  it('keeps drops inside the rails and reaches all seven pockets without stalling', () => {
    const slots = new Set<number>();
    for (let aim = 0; aim <= width; aim += 10) {
      for (const velocity of [-240, 0, 240]) {
        const { frames, slot } = drop(aim, velocity);
        slots.add(slot);
        expect(frames.every(({ x }) => x >= radius && x <= width - radius)).toBe(true);
        expect(frames.at(-13)!.y).toBeGreaterThan(850);
        expect(frames.at(-1)!.x).toBe(slot * 100 + 50);
      }
    }
    expect(slots).toEqual(new Set([0, 1, 2, 3, 4, 5, 6]));
  });

  it('uses recent movement for a bounded flick and carries the drag angle into flight', () => {
    const samples = [{ x: 100, time: 0 }, { x: 350, time: 100 }];
    expect(flickVelocity(samples, { x: 300, time: 120 })).toBe(-240);
    expect(flickVelocity(samples, { x: 400, time: 120 })).toBe(240);
    expect(flickVelocity(samples, { x: 351, time: 120 })).toBe(0);
    expect(flickVelocity(samples, { x: 350, time: 220 })).toBe(0);
    const swing = { angle: 0.3, spin: 2 };
    const right = drop(350, 120, swing).frames[4];
    expect(right.x).toBeGreaterThan(350);
    expect(right.angle).toBeGreaterThan(swing.angle);
    const released = drop(350, 0, swing).frames[4];
    expect(released.x).toBeCloseTo(heldPuck(350, swing).x);
    expect(released.angle).toBeGreaterThan(swing.angle);
  });

  it('lags behind the grip, swings past center and damps back to rest', () => {
    const pull = swingPuck(rest, 60, 0);
    const lag = swingPuck(pull, 0, 100);
    expect(heldPuck(350, lag).x).toBeLessThan(350);
    expect(swingPuck(rest, -60, 0).spin).toBe(-pull.spin);
    const rebound = swingPuck(lag, 0, 225);
    expect(heldPuck(350, rebound).x).toBeGreaterThan(350);
    expect(Math.abs(rebound.angle)).toBeLessThan(lag.angle);
    expect(swingPuck(swingPuck(rebound, 0, 900), 0, 900)).toBe(rest);
  });

  it('changes spin on glancing impacts, even with no initial spin', () => {
    const { frames } = drop(330, 0);
    expect(frames[0].angle).toBe(0);
    expect(frames.some(frame => frame.hit >= 0)).toBe(true);
    expect(frames.some(frame => Math.abs(frame.angle) > 1)).toBe(true);
  });

  it('consumes a shield only on a loss and never takes points below zero', () => {
    const start = { points: 0, shield: false };
    expect(resolvePocket(start, 'Mystery', .9).points).toBe(0);
    expect(resolvePocket(start, 'Cheers', 0).points).toBe(1);
    expect(resolvePocket(start, 'King', 0).points).toBe(3);
    const shield = resolvePocket(start, 'Shield', 0);
    const bonus = resolvePocket(shield, 'Mystery', .1);
    expect(bonus).toMatchObject({ points: 3, shield: true });
    const blocked = resolvePocket(bonus, 'Mystery', .9);
    expect(blocked).toMatchObject({ points: 3, shield: false });
    expect(resolvePocket(blocked, 'Mystery', .9).points).toBe(2);
  });
});
