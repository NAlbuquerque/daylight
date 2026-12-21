import { expect, it } from 'vitest';
import { sleeveWear } from './sleeveWear';

it('keeps each sleeve at a consistent, visible tilt and varies it across albums', () => {
  const angles = Array.from({ length: 32 }, (_, index) => sleeveWear(String(index)).angle);
  expect(sleeveWear('0').angle).toBe(angles[0]);
  expect(Math.min(...angles)).toBeGreaterThanOrEqual(-25);
  expect(Math.max(...angles)).toBeLessThanOrEqual(-5);
  expect(Math.max(...angles) - Math.min(...angles)).toBeGreaterThan(10);
});
