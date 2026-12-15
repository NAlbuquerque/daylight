import { expect, it, vi } from 'vitest';
import { createReleaseHistory } from './release-history';

it('shares reads, keeps published releases and retries after a failed refresh', async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json([
      { tag_name: 'v1.0.1', draft: true }, { tag_name: 'v1.0.0', body: ' Welcome ' }, { tag_name: 'v0.9.0' },
    ]))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json([{ tag_name: 'v1.0.1', body: 'Updated' }]));
  const read = createReleaseHistory(request);
  const [first, second] = await Promise.all([read(1), read(1)]);
  expect(first).toEqual(second);
  expect(first.releases).toEqual([{ tag: 'v1.0.0', notes: 'Welcome' }, { tag: 'v0.9.0', notes: '' }]);
  expect(await read(1)).toEqual(first);
  expect(request).toHaveBeenCalledTimes(1);
  vi.useFakeTimers();
  try {
    vi.advanceTimersByTime(301000);
    expect(await read(1)).toMatchObject({ ...first, stale: true });
    expect((await read(1)).releases[0].tag).toBe('v1.0.1');
    expect(request).toHaveBeenCalledTimes(3);
  } finally { vi.useRealTimers(); }
});

it('loads older pages on demand', async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(Array.from({ length: 100 }, (_, i) => ({ tag_name: 'v1.0.' + i })),
      { headers: { Link: '<next>; rel="next"' } }))
    .mockResolvedValueOnce(Response.json([]));
  const read = createReleaseHistory(request);
  expect((await read(1)).more).toBe(true);
  expect((await read(2)).more).toBe(false);
  expect(request).toHaveBeenLastCalledWith(expect.stringContaining('&page=2'), expect.any(Object));
});
