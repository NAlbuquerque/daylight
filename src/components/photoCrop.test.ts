import { expect, it } from 'vitest';
import { photoCrop } from './photoCrop';

it('keeps the crop inside landscape and portrait images at all edges', () => {
  expect(photoCrop({ width: 800, height: 400 }, { x: 900, y: -20, zoom: 1 }))
    .toEqual({ x: 600, y: 200, size: 400 });
  expect(photoCrop({ width: 400, height: 800 }, { x: -10, y: 900, zoom: 2 }))
    .toEqual({ x: 100, y: 700, size: 200 });
});

it('zooms around the selected face away from the image center', () => {
  expect(photoCrop({ width: 1200, height: 900 }, { x: 950, y: 200, zoom: 3 }))
    .toEqual({ x: 950, y: 200, size: 300 });
});
