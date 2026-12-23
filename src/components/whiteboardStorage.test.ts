// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { boardWriter, loadBoard } from './whiteboardStorage';

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it('recovers the newest edit when a reload interrupts a write, without replacing a newer remote board', async () => {
  const first = { width: 400, height: 600, neon: true, strokes: [] };
  const latest = { ...first, neon: false };
  const request = vi.fn().mockReturnValueOnce(new Promise(() => {}));
  vi.stubGlobal('fetch', request);
  const writer = boardWriter(2, vi.fn());
  writer.save(first);
  writer.save(latest);
  expect(request).toHaveBeenCalledTimes(1);
  writer.onPageHide();
  const signal = new AbortController().signal;
  request.mockResolvedValueOnce(Response.json({ revision: 2, board: null }));
  expect((await loadBoard(signal)).draft).toEqual(latest);
  request.mockResolvedValueOnce(Response.json({ revision: 3, board: first }));
  expect((await loadBoard(signal)).draft).toEqual(latest);
  request.mockResolvedValueOnce(Response.json({ revision: 3, board: { ...first, width: 700 } }));
  expect((await loadBoard(signal)).draft).toBeUndefined();
});
