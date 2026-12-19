import { expect, it, vi } from 'vitest';
import { musicBrainz } from './musicbrainz.ts';

const track = { title: 'Track', artist: 'Artist', album: 'Album' };
const match = {
  id: 'ab832002-cb89-48a3-bfe1-bb63301e1123', title: 'Track', 'artist-credit': [{ name: 'Artist' }],
  releases: [{ title: 'Album' }], 'first-release-date': '1995-03-01',
};

it('shares recording searches and credits and expires them after one day', async () => {
  const request = vi.fn(async (url: string | URL | Request) => String(url).includes('query=')
    ? Response.json({ count: 1, recordings: [match] })
    : Response.json({ relations: [{ type: 'instrument', artist: { name: 'Sam' }, attributes: ['bass'] }] }));
  const lookup = musicBrainz('test@example.org', request);
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => ++time * 2000);
  let time = 0;
  try {
    const notes = { year: '1995', musician: 'Sam', instrument: 'bass' };
    await expect(Promise.all([lookup(track), lookup(track)])).resolves.toEqual([notes, notes]);
    expect(await lookup(track)).toEqual(notes);
    expect(request).toHaveBeenCalledTimes(2);
    time += 43200;
    expect(await lookup(track)).toEqual(notes);
    expect(request).toHaveBeenCalledTimes(4);
  } finally { clock.mockRestore(); }
});

it('retries provider failures and skips credits for ambiguous recordings', async () => {
  const request = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ count: 2, recordings: [match, match] }));
  const lookup = musicBrainz('test@example.org', request);
  await expect(lookup(track)).rejects.toThrow();
  await expect(lookup(track)).resolves.toEqual({});
  await expect(lookup(track)).resolves.toEqual({});
  expect(request).toHaveBeenCalledTimes(2);
});
