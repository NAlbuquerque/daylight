import { expect, it, vi } from 'vitest';
import { fitPhotoSelection, photoCompositionAt, photoRows, portraitColumnShare, portraitTileCount, replacePhotoSet, rotatePhotos, startingPhotos } from './screenSaverPhotos';

const library = ['coast', 'forest', 'mountains', 'sky', 'field', 'lake', 'garden', 'rock'];

it('shuffles the initial tiles while keeping each source unique', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    expect(startingPhotos(library, false, 6)).toEqual(library.slice(0, 6));
    expect(startingPhotos([...library, 'coast'], true, 6)).toEqual(library.slice(1, 7));
  } finally {
    random.mockRestore();
  }
});

it('uses an off-screen photo when available and swaps positions when every photo is visible', () => {
  const visible = library.slice(0, 6);
  expect(rotatePhotos(library, visible, 0)).toEqual(['garden', ...visible.slice(1)]);
  expect(rotatePhotos(library, visible, 0, 0.9)).toEqual(['rock', ...visible.slice(1)]);
  expect(rotatePhotos(visible, visible, 0, 0.9)).toEqual(['lake', ...visible.slice(1, -1), 'coast']);
  expect(rotatePhotos(['coast'], ['coast'], 0, 0.9)).toEqual(['coast']);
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

it('resizes the portrait selection without repeating any photo and retains photos that still fit', () => {
  const visible = library.slice(1, 5);
  const increased = fitPhotoSelection(library, visible, 5, 0.75);
  expect(increased).toEqual([...visible, 'rock']);
  expect(fitPhotoSelection(library, increased, 4)).toEqual(visible);
});

it('replaces a smaller tile when its photo moves into the full-width slot', () => {
  expect(fitPhotoSelection(['forest', 'lake', 'coast', 'dunes', 'falls'], ['forest', 'lake', 'sky', 'dunes', 'falls'], 5))
    .toEqual(['forest', 'lake', 'dunes', 'falls', 'coast']);
});

it('replaces all outgoing photos when enough off-screen photos are available', () => {
  const portraits = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
  const landscapes = ['l1', 'l2', 'l3', 'l4'];
  const previous = { landscape: ['l1'], secondary: ['p1', 'p2', 'p3', 'p4', 'p5'] };
  const next = replacePhotoSet(portraits, landscapes, previous, 5);
  expect(next).toEqual({ landscape: ['l2'], secondary: ['p6', 'p7', 'p8', 'l3', 'l4'] });
});

it('maximizes fresh photos and changes reused slots in a small library', () => {
  const previous = { landscape: ['coast'], secondary: ['forest', 'mountains', 'garden'] };
  const next = replacePhotoSet(['forest', 'mountains', 'garden', 'rock'], ['coast'], previous, 3);
  expect(next.landscape).toEqual(['coast']);
  expect(next.secondary).toContain('rock');
  expect(new Set([...next.landscape, ...next.secondary]).size).toBe(4);
  expect(next.secondary.every((photo, index) => photo !== previous.secondary[index])).toBe(true);
});
