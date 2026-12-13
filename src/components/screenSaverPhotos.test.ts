import { expect, it, vi } from 'vitest';
import { photoCompositionAt, photoOrder, photoRows, portraitColumnShare, portraitTileCount, replacePhotoSet, rotatePhotos } from './screenSaverPhotos';

const library = ['coast', 'forest', 'mountains', 'sky', 'field', 'lake', 'garden', 'rock'];

it('creates a fresh, unique order per start when shuffle is enabled', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    expect(photoOrder([...library, 'coast'], false)).toEqual(library);
    const first = photoOrder([...library, 'coast'], true);
    expect(first).toEqual([...library.slice(1), 'coast']);
    random.mockReturnValue(0.999);
    expect(photoOrder(library, true)).toEqual(library);
    expect(first).toEqual([...library.slice(1), 'coast']);
  } finally {
    random.mockRestore();
  }
});

it('reuses the same order on subsequent passes', () => {
  const order = ['field', 'rock', 'garden', 'sky'];
  const landscapes = new Set<string>();
  let rotation = replacePhotoSet({ order, remaining: order, secondary: [] }, landscapes, 1);
  const shown = [rotation.secondary[0]];

  for (let step = 1; step < order.length * 2; step++) {
    rotation = rotatePhotos(rotation, landscapes, step, false);
    shown.push(rotation.secondary[0]);
  }

  expect(shown).toEqual([...order, ...order]);
});

it('places one landscape between pairs and keeps a single portrait when that is the whole group', () => {
  expect(portraitTileCount(1, true)).toBe(1);
  expect(portraitTileCount(3, true)).toBe(2);
  expect(portraitTileCount(7, true)).toBe(4);
  expect(portraitTileCount(7, false)).toBe(6);
  expect(photoRows(['forest', 'mountains', 'garden', 'rock'], 'coast')).toEqual([
    { sources: ['forest', 'mountains'], landscape: false },
    { sources: ['coast'], landscape: true },
    { sources: ['garden', 'rock'], landscape: false },
  ]);
  expect(photoRows([], 'coast')).toEqual([{ sources: ['coast'], landscape: true }]);
});

it('moves the landscape row and gives wider photos more room in portrait pairs', () => {
  expect(photoRows(['forest', 'mountains'], 'coast', 0).map(({ landscape }) => landscape)).toEqual([true, false]);
  expect(photoRows(['forest', 'mountains'], 'coast', 1).map(({ landscape }) => landscape)).toEqual([false, true]);
  expect(photoRows(['forest', 'mountains'], 'coast', 2).map(({ landscape }) => landscape)).toEqual([true, false]);
  expect(portraitColumnShare(0.7, 1)).toBeCloseTo(0.412);
  expect(portraitColumnShare(0.3, 1)).toBe(0.4);
});

it('alternates between the current and all three six-photo compositions when the library permits', () => {
  expect([0, 2, 3, 6, 9, 12].map((step) => photoCompositionAt(step, true))).toEqual([
    'landscape-top', 'landscape-top', 'landscape-middle', 'landscape-bottom', 'current', 'landscape-top',
  ]);
  expect(photoCompositionAt(6, false)).toBe('current');
});

it('shows every photo before bringing a previous photo back across layouts', () => {
  const order = Array.from({ length: 100 }, (_, index) => `photo-${index}`);
  const landscapes = new Set(order.filter((_, index) => index % 5 === 3));
  let rotation = replacePhotoSet({ order, remaining: order, secondary: [] }, landscapes, 5);
  const initial = [rotation.widePhoto, ...rotation.secondary];
  const seen = new Set(initial);
  let visible = new Set(initial);
  let step = 0;

  while (seen.size < order.length && step < order.length) {
    step++;
    const composition = photoCompositionAt(step, true);
    const count = composition === 'current' ? 4 : 5;
    rotation = step % 3 === 0
      ? replacePhotoSet(rotation, landscapes, count)
      : rotatePhotos(rotation, landscapes, step, step % 2 === 0);
    const next = [rotation.widePhoto, ...rotation.secondary];
    expect(landscapes.has(rotation.widePhoto!)).toBe(true);
    expect(new Set(next).size).toBe(count + 1);

    for (const source of next.filter((source) => !visible.has(source))) {
      expect(seen.has(source)).toBe(false);
      seen.add(source);
    }
    visible = new Set(next);
  }

  expect(seen).toEqual(new Set(order));
});

it('uses off-screen photos before reusing visible ones when a layout changes', () => {
  const landscapes = new Set(['coast', 'lake']);
  const rotation = replacePhotoSet({ order: library, remaining: library, secondary: [] }, landscapes, 5);
  expect(rotation.widePhoto).toBe('coast');

  const next = replacePhotoSet(rotation, landscapes, 5);
  expect(next.secondary).toEqual(expect.arrayContaining(['garden', 'rock']));
  expect(new Set([next.widePhoto, ...next.secondary]).size).toBe(6);
});

it('moves the only available photos between tiles when all are already visible', () => {
  const order = ['coast', 'forest', 'garden'];
  const landscapes = new Set(['coast']);
  const rotation = replacePhotoSet({ order, remaining: order, secondary: [] }, landscapes, 2);
  expect(rotatePhotos(rotation, landscapes, 0, false)).toMatchObject({
    widePhoto: 'coast', secondary: ['garden', 'forest'],
  });
});

it('fills an expanding grid when only one photo remains in the pass', () => {
  const landscapes = new Set(library);
  const next = replacePhotoSet({
    order: library, remaining: ['rock'], widePhoto: 'coast', secondary: [],
  }, landscapes, 5);

  expect(next.widePhoto).toBe('rock');
  expect(next.secondary).toHaveLength(5);
  expect(new Set([next.widePhoto, ...next.secondary]).size).toBe(6);
});
