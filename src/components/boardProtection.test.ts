import { expect, it } from 'vitest';
import { boardRotationMinutes, defaultBoardProtection, defaultScreenSaver, isScreenSaverSettings } from '../domain/screenSaver';
import { boardPhase, shiftBoard } from './boardProtection';

it('accepts older layouts and validates each protection setting', () => {
  expect(isScreenSaverSettings(defaultScreenSaver)).toBe(true);
  for (const invalid of [{ pixelShift: 1 }, { rotate: 'yes' }, { intervalMinutes: 7 }, { photoBreaks: null }]) {
    expect(isScreenSaverSettings({ ...defaultScreenSaver, protection: { ...defaultBoardProtection, ...invalid } })).toBe(false);
  }
});

it('pauses rotation for five minutes after each half hour of boards', () => {
  for (const intervalMinutes of boardRotationMinutes) {
    const protection = { ...defaultBoardProtection, intervalMinutes, photoBreaks: true };
    const steps = 30 / intervalMinutes;
    for (let cycle = 0; cycle < 3; cycle++) {
      const start = cycle * (steps + 1);
      for (let i = 0; i < steps; i++) {
        expect(boardPhase(start + i, protection, 4, true)).toEqual({
          photos: false, duration: intervalMinutes, offset: (cycle * steps + i) % 4,
        });
      }
      expect(boardPhase(start + steps, protection, 4, true)).toMatchObject({ photos: true, duration: 5 });
    }
  }
});

it('skips unnecessary changes and supports breaks with a single board', () => {
  expect(boardPhase(1, defaultBoardProtection, 3, true)).toEqual({ photos: false, duration: 5, offset: 1 });
  expect(boardPhase(1, { ...defaultBoardProtection, rotate: false }, 3, true).duration).toBe(0);
  const options = { ...defaultBoardProtection, photoBreaks: true };
  for (const count of [0, 1]) {
    expect(boardPhase(0, options, count, false).duration).toBe(0);
    expect(boardPhase(0, options, count, true).duration).toBe(30);
    expect(boardPhase(1, options, count, true).photos).toBe(true);
  }
});

it('moves the frame without exposing the edges', () => {
  let previous = { x: 0, y: 0 };
  for (let i = 0; i < 100; i++) {
    const next = shiftBoard(previous, i / 100);
    expect(Math.max(Math.abs(next.x), Math.abs(next.y))).toBeLessThanOrEqual(8);
    const distance = Math.hypot(next.x - previous.x, next.y - previous.y);
    expect(distance).toBeGreaterThanOrEqual(8);
    expect(distance).toBeLessThanOrEqual(16);
    previous = next;
  }
});
