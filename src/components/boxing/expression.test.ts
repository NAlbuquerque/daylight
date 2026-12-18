import { expect, it } from 'vitest';
import { fight, initialFight, type Height } from '../../domain/boxing';
import { expression, lipPoint, lipSteps } from './expression';

function hit(height: Height) {
  const swing = fight({ ...initialFight, phase: 'idle' }, { type: 'punch', height, hand: 'left', time: 0 });
  return fight(swing, { type: 'land', swing: swing.pending[0] });
}

it.each(['mid', 'low'] as const)('opens a round mouth for a clean %s hit, then closes it', (height) => {
  const state = hit(height);
  const pose = expression(state, 250, 0);
  const top = lipPoint(pose, lipSteps / 4);
  const bottom = lipPoint(pose, lipSteps * 3 / 4);
  expect(top.y - bottom.y).toBeGreaterThan(0.1);
  expect(pose.width).toBeCloseTo(pose.gap, 1);
  expect(expression(state, 500, 0).gap).toBe(0);
  const blocked = fight(state, { type: 'punch', height, hand: 'right', time: 700 });
  const deflected = fight(blocked, { type: 'land', swing: blocked.pending[0] });
  expect(expression(deflected, 50, 0).gap).toBe(0);
});

it('grimaces on a head shot and looks dazed during the rest of a stagger', () => {
  const state = { ...hit('high'), phase: 'stagger' as const };
  expect(expression(state, 100, 0).bend).toBeLessThan(0);
  expect(expression(state, 550, 0).wobble).toBeGreaterThan(0);
  expect(expression(initialFight, Infinity, 0).bend).toBeGreaterThan(0);
  expect(expression({ ...initialFight, phase: 'windup' }, Infinity, 0).bend).toBeLessThan(0);
});
