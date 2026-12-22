import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { musicBrainzReader } from './musicbrainz.ts';
import { openSleeves } from './sleeves.ts';

const track = { title: 'First', artist: 'Artist', album: 'Album' };
const id = 'ab832002-cb89-48a3-bfe1-bb63301e1123';
const release = { id, status: 'Official', title: 'Album', 'artist-credit': [{ name: 'Artist' }], media: [{ format: '12" Vinyl' }] };
const directory = () => mkdtempSync(join(tmpdir(), 'daylight-sleeves-'));
let path: string;
let cache: ReturnType<typeof openSleeves>;
afterEach(() => {
  cache.close();
  rmSync(path, { recursive: true, force: true });
});

function reader() {
  return musicBrainzReader('test@example.org', async () => Response.json({ releases: [
    { ...release, id: 'a'.repeat(36), media: [{ format: 'CD' }] },
    { ...release, id: 'b'.repeat(36), title: 'Other' }, release,
  ] }));
}

const scans = vi.fn(async (url: string | URL | Request) => {
  if (String(url).endsWith('/')) return Response.json({ images: [
    { id: 1, front: true, approved: true, types: ['Front'] },
    { id: 2, back: true, approved: true, types: ['Back'] },
    { id: 3, approved: true, types: ['Medium'], comment: 'Side A label' },
  ] });
  return new Response(Uint8Array.of(255, 216, 255, 217));
});

it('shares one vinyl lookup per album and serves the same scans offline after a restart', async () => {
  path = directory();
  scans.mockClear();
  cache = openSleeves(path, reader(), scans);
  const [first, second] = await Promise.all([cache.lookup(track), cache.lookup({ ...track, title: 'Second' })]);
  expect(first).toEqual(second);
  expect(scans).toHaveBeenCalledTimes(4);
  expect(scans.mock.calls[0][0]).toBe('https://coverartarchive.org/release/' + id + '/');
  cache.close();
  const offline = vi.fn().mockRejectedValue(new Error('offline'));
  cache = openSleeves(path, offline, offline);
  expect(await cache.lookup(track)).toEqual(first);
  for (const side of ['front', 'back', 'label'] as const) {
    const version = new URL(first[side]!, 'http://localhost').searchParams.get('scan')!;
    expect(cache.image(version, side)).toHaveLength(4);
    expect(cache.image(version, 'album')).toBeUndefined();
  }
  expect(offline).not.toHaveBeenCalled();
});

it('retries a provider failure and evicts old artwork at the storage limit', async () => {
  path = directory();
  const read = vi.fn().mockResolvedValueOnce({ releases: [release] }).mockResolvedValueOnce({ releases: [release] })
    .mockResolvedValueOnce({ releases: [{ ...release, title: 'Next album' }] });
  scans.mockResolvedValueOnce(new Response(null, { status: 503 }));
  cache = openSleeves(path, read, scans, 12);
  await expect(cache.lookup(track)).rejects.toThrow();
  const art = await cache.lookup(track);
  const version = new URL(art.front!, 'http://localhost').searchParams.get('scan')!;
  expect(cache.image(version, 'front')).toHaveLength(4);
  await cache.lookup({ ...track, album: 'Next album' });
  expect(cache.image(version, 'front')).toBeUndefined();
  expect(read).toHaveBeenCalledTimes(3);
});

it.each(['CD', 'Cassette'])('prefers a matching %s pair over an incomplete vinyl edition', async format => {
  path = directory();
  const read = vi.fn().mockResolvedValueOnce({ releases: [release] });
  if (format === 'Cassette') read.mockResolvedValueOnce({ releases: [] });
  read.mockResolvedValueOnce({ releases: [{ ...release, id: 'a'.repeat(36), media: [{ format }] }] });
  scans.mockClear().mockResolvedValueOnce(Response.json({ images: [
    { id: 7, front: true, approved: true, types: ['Front'] },
  ] }));
  cache = openSleeves(path, read, scans);
  const result = await cache.lookup(track);
  expect(result.format).toBe(format);
  expect(result.back).toBeTruthy();
  expect(result.label).toBeUndefined();
  expect(read.mock.calls.map(([url]) => new URLSearchParams(url.split('?')[1]).get('query')?.split('format:')[1]))
    .toEqual(format === 'CD' ? ['*Vinyl', 'CD'] : ['*Vinyl', 'CD', 'Cassette']);
  expect(scans.mock.calls.slice(-2).every(([url]) => String(url).includes('a'.repeat(36)))).toBe(true);
  expect(await cache.lookup(track)).toEqual(result);
});

it('refreshes a front-only sleeve after a day and preserves the cached front offline', async () => {
  path = directory();
  const read = vi.fn().mockResolvedValueOnce({ releases: [release] })
    .mockResolvedValueOnce({ releases: [] }).mockResolvedValueOnce({ releases: [] })
    .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ releases: [release] });
  scans.mockClear().mockResolvedValueOnce(Response.json({ images: [
    { id: 7, front: true, approved: true, types: ['Front'] },
  ] }));
  cache = openSleeves(path, read, scans);
  const first = await cache.lookup(track);
  expect(first.front).toBeTruthy();
  expect(first.back).toBeUndefined();
  expect(await cache.lookup(track)).toEqual(first);
  expect(read).toHaveBeenCalledTimes(3);
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 86_400_001);
  try {
    expect(await cache.lookup(track)).toEqual(first);
    expect((await cache.lookup(track)).back).toBeTruthy();
    expect(read).toHaveBeenCalledTimes(5);
  } finally { clock.mockRestore(); }
});
