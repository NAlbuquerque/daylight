import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { duration, fallDuration, initialFight } from '../../domain/boxing';
import { glovePose, knockdownPose } from './motion';

it.each([-1, 1])('turns glove %i over for a jab and arcs inward for a hook', side => {
  const rest = glovePose(side, 'high', 0, 0, 0, false);
  const jab = glovePose(side, 'high', 125, 0, 0, false);
  const swing = glovePose(side, 'mid', 90, 0, 0, false);
  const hook = glovePose(side, 'mid', 145, 0, 0, false);
  const low = glovePose(side, 'low', 140, 0, 0, false);
  expect(jab.position.y).toBeGreaterThan(hook.position.y);
  expect(low.position.y).toBeLessThan(hook.position.y);
  expect(jab.position.z).toBeLessThan(rest.position.z);
  expect(jab.wrist.angleTo(rest.wrist)).toBeGreaterThan(0.7);
  expect(Math.abs(swing.position.x)).toBeGreaterThan(Math.abs(rest.position.x));
  expect(new Vector3(0, 1, 0).applyQuaternion(hook.wrist).x * side).toBeLessThan(-0.7);
  expect(glovePose(side, 'mid', 350, 0, 0, false)).toEqual(rest);
});

it('loads below resting height for an uppercut and lets guard override extension', () => {
  const rest = glovePose(1, 'super', 0, 0, 0, false);
  const load = glovePose(1, 'super', 83, 0, 0, false);
  const hit = glovePose(1, 'super', 210, 0, 0, false);
  expect(load.position.y).toBeLessThan(rest.position.y);
  expect(hit.position.y).toBeGreaterThan(rest.position.y);
  expect(new Vector3(0, 1, 0).applyQuaternion(hit.wrist).y).toBeGreaterThan(0.8);
  expect(glovePose(1, 'super', 210, 1, 0, false).position.z).toBeGreaterThan(hit.position.z);
});

it('loads a single heavy high punch below the jab and turns the palm upward at contact', () => {
  const upper = (time: number) => glovePose(1, 'high', time, 0, 0, false, 1.34, true);
  expect(upper(125).position.y).toBeLessThan(upper(0).position.y);
  expect(upper(285).position.y).toBeGreaterThan(1.8);
  expect(new Vector3(0, 1, 0).applyQuaternion(upper(285).wrist).y).toBeGreaterThan(0.8);
  expect(upper(720)).toEqual(upper(0));
});

it('finishes falling before the count and sits up before straightening the knees', () => {
  const down = { ...initialFight, pulse: 0, phase: 'down' as const };
  const rising = { ...down, phase: 'rising' as const };
  const onMat = knockdownPose(down, fallDuration, false);
  expect(onMat.fall).toBe(1);
  expect(knockdownPose(down, 0, false).fall).toBe(0);
  expect(knockdownPose(rising, 0, false)).toEqual(onMat);
  const seated = knockdownPose(rising, duration(rising) / 2, false);
  expect(seated.tilt).toBeLessThan(seated.fall);
  expect(knockdownPose(rising, duration(rising), false).fall).toBe(0);
  expect(knockdownPose(down, 0, true)).toEqual(knockdownPose(down, fallDuration, true));
});
