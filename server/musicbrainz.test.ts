import { expect, it, vi } from 'vitest';
import { musicBrainz, musicBrainzReader } from './musicbrainz.ts';

const track = { title: 'Track', artist: 'Artist', album: 'Album' };
const match = {
  id: 'ab832002-cb89-48a3-bfe1-bb63301e1123', title: 'Track', 'artist-credit': [{ name: 'Artist' }],
  releases: [{ title: 'Album' }], 'first-release-date': '1995-03-01',
};

it('shares recording searches and credits and expires them after one year', async () => {
  const request = vi.fn(async (url: string | URL | Request) => String(url).includes('query=')
    ? Response.json({ count: 1, recordings: [match] })
    : Response.json({ relations: [{ type: 'instrument', artist: { name: 'Sam' }, attributes: ['bass'] }] }));
  const lookup = musicBrainz('test@example.org', request);
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => ++time * 2000);
  let time = 0;
  try {
    const notes = { year: '1995', released: '1995-03-01', musician: 'Sam', instrument: 'bass' };
    await expect(Promise.all([lookup(track), lookup(track)])).resolves.toMatchObject([notes, notes]);
    expect(await lookup(track)).toMatchObject(notes);
    expect(request).toHaveBeenCalledTimes(2);
    time += 43200 * 200;
    expect(await lookup(track)).toMatchObject(notes);
    expect(request).toHaveBeenCalledTimes(2);
    time += 43200 * 165;
    expect(await lookup(track)).toMatchObject(notes);
    expect(request).toHaveBeenCalledTimes(4);
  } finally { clock.mockRestore(); }
});

it('retries provider failures and skips credits for ambiguous recordings', async () => {
  const request = vi.fn().mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValueOnce(Response.json({ count: 2, recordings: [match, match] }));
  const lookup = musicBrainz('test@example.org', request);
  await expect(lookup(track)).rejects.toThrow();
  const first = await lookup(track);
  expect(first.lookups).toMatchObject([{ outcome: 'No match' }]);
  expect(await lookup(track)).toEqual({ lookups: [{ ...first.lookups![0], cached: true }] });
  expect(request).toHaveBeenCalledTimes(2);
});

it('matches dotted titles and anniversary compilations, retrying a busy provider', async () => {
  const album = 'ABBA Gold: Greatest Hits (40th Anniversary Edition)';
  const release = { title: 'Gold: Greatest Hits' };
  const recording = {
    ...match, title: 'SOS', 'artist-credit': [{ name: 'ABBA' }], length: 202000,
    releases: Array(35).fill(release), 'first-release-date': '1975-04-21',
  };
  const other = { ...recording, id: 'bb57378e-cd60-4e10-85ef-ce2dca5fd84c', releases: [release], length: 201426 };
  const request = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ count: 2, recordings: [other, recording] }))
    .mockResolvedValueOnce(Response.json({ relations: [{ type: 'instrument', artist: { name: 'Benny Andersson' }, attributes: ['keyboard'] }] }));
  const lookup = musicBrainz('test@example.org', request);
  await expect(lookup({ title: 'S.O.S.', artist: 'ABBA', album, duration: 201 })).resolves.toMatchObject({
    year: '1975', released: '1975-04-21', musician: 'Benny Andersson', instrument: 'keyboard',
  });
  expect(new URL(request.mock.calls[0][0]).searchParams.get('query')).toBe('recording:"SOS" AND artist:"ABBA" AND release:"Gold: Greatest Hits"');
  expect(request.mock.calls[2][0]).toContain(recording.id);
  expect(request).toHaveBeenCalledTimes(3);
}, 8000);

it('connects the songwriter and multi-instrumentalist on The Best of Sade by artist ID', async () => {
  const title = 'Your Love Is King';
  const album = 'The Best of Sade';
  const sade = { id: 'adu', name: 'Sade Adu' };
  const stuart = { id: 'matthewman', name: 'Stuart Matthewman' };
  const recording = { ...match, title, 'artist-credit': [{ name: 'Sade' }], length: 222000,
    releases: [{ title: album }], 'first-release-date': '1984' };
  const request = vi.fn().mockResolvedValueOnce(Response.json({ count: 1, recordings: [recording] }))
    .mockResolvedValueOnce(Response.json({ relations: [
      { type: 'instrument', artist: { id: 'denman', name: 'Paul S. Denman' }, attributes: ['bass guitar'] },
      { type: 'producer', artist: { name: 'Alex' }, begin: '1983-11', end: '1984-01' },
      { type: 'vocal', artist: sade, attributes: ['lead'] },
      { type: 'producer', artist: { name: 'Jo' } },
      { type: 'recorded at', begin: '1983', place: { name: 'Studio A' } },
      { type: 'instrument', artist: stuart, attributes: ['guitar', 'saxophone'] },
      { type: 'performance', work: { relations: [
        { type: 'lyricist', artist: sade }, { type: 'composer', artist: sade }, { type: 'composer', artist: stuart },
      ] } },
    ] }));
  const lookup = musicBrainz('test@example.org', request);
  await expect(lookup({ title, artist: 'Sade', album, duration: 222 })).resolves.toMatchObject({
    dates: [{ role: 'Produced', begin: '1983-11', end: '1984-01' }, { role: 'Recorded', begin: '1983' }],
    additionalCredits: ['Sade Adu — lead vocals'],
    year: '1984', credits: ['Paul S. Denman — bass guitar', 'Produced by Alex and Jo', 'Recorded at Studio A'],
    note: 'Stuart Matthewman co-wrote the song with Sade Adu and played guitar and saxophone on this recording.',
  });
  expect(request.mock.calls[1][0]).toContain('work-level-rels');
  expect(request).toHaveBeenCalledTimes(2);
});

it('honors a long provider cooldown across covers and credits without blocking fallback', async () => {
  const request = vi.fn().mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '30' } }))
    .mockResolvedValueOnce(Response.json({ count: 0, recordings: [] }));
  const read = musicBrainzReader('test@example.org', request);
  vi.useFakeTimers();
  try {
    await expect(read('release?')).rejects.toThrow();
    vi.advanceTimersByTime(15_000);
    await expect(read('recording?')).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15_000);
    await expect(read('recording?')).resolves.toMatchObject({ count: 0 });
    expect(request).toHaveBeenCalledTimes(2);
  } finally { vi.useRealTimers(); }
});

it('spaces concurrent sleeve and credit requests through the same reader', async () => {
  const starts: number[] = [];
  const read = musicBrainzReader('test@example.org', async () => {
    starts.push(Date.now());
    return Response.json({});
  });
  await Promise.all([read('release?'), read('recording?')]);
  expect(starts).toHaveLength(2);
  expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(1490);
});

it('keeps cover requests out of a credit retry and stops after two busy responses', async () => {
  const request = vi.fn().mockImplementation(async () => new Response(null, { status: 503 }));
  const read = musicBrainzReader('test@example.org', request);
  const credits = read('recording?');
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  await expect(read('release?')).rejects.toThrow('cooldown');
  await expect(credits).rejects.toThrow('503');
  await expect(read('release?')).rejects.toThrow('cooldown');
  expect(request).toHaveBeenCalledTimes(2);
});
