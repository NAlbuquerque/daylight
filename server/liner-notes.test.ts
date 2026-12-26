import { musicDefaults } from './music-settings.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { notesCache } from './notes-cache.ts';
import { DatabaseSync } from 'node:sqlite';
import { openActivity, providerWarning } from './activity.ts';
import { expect, it, vi } from 'vitest';
import { linerNotes } from './liner-notes.ts';

const track = { artist: 'Sade', title: 'Your Love Is King', album: 'The Best of Sade' };
const env = { HOMECALENDAR_GEMINI_LINER_NOTES: '1', HOMECALENDAR_GEMINI_API_KEY: 'test' };
const extract = 'The tenor saxophone is played by Stuart Matthewman.';
const article = () => Response.json({ query: { pages: [{ ns: 0, title: track.title, extract: 'Sade. ' + extract + ' The single spent 12 weeks on the UK Singles Chart.' }] } });
const note = 'Stuart Matthewman plays tenor saxophone.';
const generation = (quote: string) => Response.json({ candidates: [{ finishReason: 'STOP', content: {
  parts: [{ text: JSON.stringify({ title: track.title, evidence: [quote], note }) }],
} }] });

it('does not opt briefing users into sending track data', () => {
  expect(linerNotes({ HOMECALENDAR_GEMINI_API_KEY: 'test' })).toBeUndefined();
});

it('shares and caches the sourced fallback when MusicBrainz is unavailable', async () => {
  const request = vi.fn().mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValueOnce(article()).mockResolvedValueOnce(generation(extract));
  const warn = vi.fn();
  const lookup = linerNotes({ ...env, HOMECALENDAR_MUSICBRAINZ_CONTACT: 'test@example.org' }, request, undefined, warn)!;
  const expected = { note, article: track.title };
  const [first, second] = await Promise.all([lookup(track), lookup(track)]);
  expect(first).toMatchObject(expected);
  expect(second).toEqual(first);
  expect(warn).toHaveBeenCalledWith('Liner notes could not load MusicBrainz credits (HTTP 500).');
  expect(first.lookups).toMatchObject([{ outcome: 'Failed' }, { source: 'Gemini', outcome: 'Notes found' }]);
  request.mockResolvedValueOnce(Response.json({ count: 0, recordings: [] }));
  expect(await lookup(track)).toMatchObject({ ...expected, lookups: [
    { outcome: 'No match' }, { ...first.lookups![1], cached: true },
  ] });
  expect(request).toHaveBeenCalledTimes(4);
  expect(request.mock.calls[1][1].headers).not.toHaveProperty('x-goog-api-key');
  expect(request.mock.calls[2][1].headers['x-goog-api-key']).toBe('test');
});

it('rejects fabricated evidence and retries failed requests after the cooldown', async () => {
  const request = vi.fn().mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(article()).mockResolvedValueOnce(generation('A different quotation.'));
  const warn = vi.fn();
  const lookup = linerNotes(env, request, undefined, warn)!;
  vi.useFakeTimers();
  try {
    expect((await lookup(track)).lookups).toMatchObject([{ source: 'Wikipedia', outcome: 'Failed' }]);
    expect(warn).toHaveBeenCalledWith('Liner notes lookup failed at Wikipedia.');
    vi.advanceTimersByTime(15000);
    expect(await lookup(track)).toEqual({ lookups: [{ source: 'Gemini', outcome: 'No verified notes', at: Date.now() }] });
    expect((await lookup(track)).lookups?.[0].cached).toBe(true);
    vi.advanceTimersByTime(300_000);
    request.mockResolvedValueOnce(article()).mockResolvedValueOnce(generation(extract));
    expect((await lookup(track)).note).toBe(note);
    expect(request).toHaveBeenCalledTimes(5);
  } finally { vi.useRealTimers(); }
});

it('automatically adds sourced sleeve facts without losing credits or accepting unsupported chart numbers', async () => {
  const read = vi.fn().mockResolvedValueOnce({ count: 1, recordings: [{
    id: 'a'.repeat(36), title: track.title, 'artist-credit': [{ name: track.artist }], releases: [{ title: track.album }],
  }] }).mockResolvedValueOnce({ relations: [{ type: 'producer', artist: { name: 'Sam' } }] });
  const chart = 'The single spent 12 weeks on the UK Singles Chart.';
  const facts = [
    { topic: 'Charts', text: chart, title: track.title, evidence: [chart] },
    { topic: 'Charts', text: chart.replace('12', '100'), title: track.title, evidence: [chart] },
    { topic: 'Artist', text: 'Unverified story', title: track.title, evidence: ['Not in the article.'] },
  ];
  const request = vi.fn().mockResolvedValueOnce(article()).mockResolvedValueOnce(Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ facts }) }] } }],
  }));
  const lookup = linerNotes({ ...env, HOMECALENDAR_MUSICBRAINZ_CONTACT: 'test@example.org' }, request, read)!;
  const result = await lookup(track);
  expect(result).toMatchObject({ credits: ['Produced by Sam'], facts: [{ topic: 'Charts', text: chart, article: track.title }] });
  expect(await lookup(track)).toEqual({ ...result, lookups: result.lookups?.map(entry => ({ ...entry, cached: true })) });
  expect(request).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenCalledTimes(2);
});

it('records Gemini errors in the general log without including track data or credentials', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const activity = openActivity(db);
    const request = vi.fn().mockResolvedValueOnce(article()).mockResolvedValueOnce(new Response(null, { status: 429 }));
    const lookup = linerNotes(env, request, undefined, providerWarning(activity, 'sonos'))!;
    expect((await lookup(track)).lookups).toMatchObject([{ source: 'Gemini', outcome: 'Failed' }]);
    expect(activity.snapshot().logs).toMatchObject([{
      source: 'sonos', level: 'warning', message: 'Liner notes lookup failed at Gemini (HTTP 429).',
    }]);
  } finally { db.close(); }
});

it('searches for an albumless song and shares verified results without querying MusicBrainz', async () => {
  const read = vi.fn();
  const request = vi.fn().mockResolvedValueOnce(Response.json({ query: { pages: [] } }))
    .mockResolvedValueOnce(article()).mockResolvedValueOnce(generation(extract));
  const lookup = linerNotes({ ...env, HOMECALENDAR_MUSICBRAINZ_CONTACT: 'test@example.org' }, request, read)!;
  const radio = { ...track, album: '', title: track.title + ' - 2020 Remaster' };
  expect(await lookup(radio)).toMatchObject({ note, article: track.title });
  expect((await lookup(radio)).lookups?.[0].cached).toBe(true);
  expect(read).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledTimes(3);
  expect(new URL(request.mock.calls[1][0]).searchParams.get('gsrsearch')).toBe('"sade" "your love is king" song');
});

it('uses a longer artist biography when the song has no matching article', async () => {
  const title = 'Sade (band)';
  const bio = (text: string) => Response.json({ query: { pages: [{ ns: 0, title, extract: 'Sade are a band. ' + text }] } });
  const detail = 'The members met in an earlier group.';
  const request = vi.fn().mockResolvedValueOnce(bio('')).mockResolvedValueOnce(Response.json({ batchcomplete: true }))
    .mockResolvedValueOnce(bio(detail)).mockResolvedValueOnce(Response.json({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({
        facts: [{ topic: 'Artist', text: detail, title, evidence: [detail] }],
      }) }] } }],
    }));
  expect(await linerNotes(env, request)!(track)).toMatchObject({ note: detail, article: title });
  expect(request).toHaveBeenCalledTimes(4);
});

it.each([true, false])('finds a cover beyond the intro and a biography with a middle name during a 503 (Gemini available: %s)', async available => {
  const artist = 'George Benson';
  const album = "Breezin'";
  const title = album + ' (song)';
  const bio = 'George Washington Benson is an American jazz guitarist.';
  const original = 'Another performer recorded the original instrumental.';
  const cover = 'George Benson later covered the instrumental.';
  const page = (title: string, extract: string) => ({ ns: 0, title, extract });
  const articles = (...pages: ReturnType<typeof page>[]) => Response.json({ query: { pages } });
  const read = vi.fn().mockRejectedValue(new Error('503'));
  const request = vi.fn().mockResolvedValueOnce(articles(page(album, "Breezin' is an album by George Benson."),
    page(title, original), page(artist, bio))).mockResolvedValueOnce(articles(page(title, original + ' ' + cover)))
    .mockResolvedValueOnce(articles(page(artist, bio))).mockResolvedValueOnce(available ? Response.json({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({
        note: cover, evidence: [cover], title, facts: [{ topic: 'Artist', title: artist, text: bio, evidence: [bio] }],
      }) }] } }],
    }) : new Response(null, { status: 503 }));
  const lookup = linerNotes({ ...env, HOMECALENDAR_MUSICBRAINZ_CONTACT: 'test@example.org' }, request, read, vi.fn())!;
  const result = await lookup({ title: 'Breezin’', album, artist });
  expect(new URL(request.mock.calls[1][0]).searchParams.get('titles')).toBe(title);
  expect(result.facts).toContainEqual({ topic: 'Artist', article: artist, text: bio });
  if (available) expect(result).toMatchObject({ note: cover, article: title });
  else expect(result).toMatchObject({ excerpt: true, lookups: [{ outcome: 'Failed' }, { outcome: 'Failed' }] });
  expect(request).toHaveBeenCalledTimes(4);
});

it('starts stories while MusicBrainz is pending and reuses each provider independently after a restart', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-notes-'));
  const both = { ...env, HOMECALENDAR_MUSICBRAINZ_CONTACT: 'test@example.org' };
  let cache = notesCache(directory);
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>(done => { resolve = done; });
  const read = vi.fn().mockReturnValueOnce(promise).mockResolvedValueOnce({
    relations: [{ type: 'producer', artist: { name: 'Sam' } }],
  });
  const request = vi.fn().mockResolvedValueOnce(article()).mockResolvedValueOnce(generation(extract));
  const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
  try {
    const lookup = linerNotes(both, request, read, vi.fn(), cache)!;
    const first = lookup(track);
    expect(request).toHaveBeenCalledTimes(1);
    resolve({ count: 1, recordings: [{ id: 'a'.repeat(36), title: track.title,
      'artist-credit': [{ name: track.artist }], releases: [{ title: track.album }] }] });
    const expected = { credits: ['Produced by Sam'], facts: [{ text: note }] };
    expect(await first).toMatchObject(expected);
    cache.close();
    now.mockReturnValue(1000 + 220 * 86_400_000);
    cache = notesCache(directory);
    const replay = linerNotes(both, request, read, vi.fn(), cache)!;
    expect(await replay(track)).toMatchObject({ ...expected, lookups: [{ cached: true }, { cached: true }] });
    const creditsOnly = linerNotes({ HOMECALENDAR_MUSICBRAINZ_CONTACT: 'test@example.org' }, request, read, vi.fn(), cache)!;
    expect((await creditsOnly(track)).facts).toBeUndefined();
    const storiesOnly = linerNotes(env, request, read, vi.fn(), cache)!;
    expect(await storiesOnly(track)).toMatchObject({ note, lookups: [{ source: 'Gemini', cached: true }] });
    expect(read).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenCalledTimes(2);
    now.mockReturnValue(1000 + 365 * 86_400_000);
    request.mockResolvedValueOnce(article()).mockResolvedValueOnce(generation(extract));
    expect((await storiesOnly(track)).note).toBe(note);
    expect(request).toHaveBeenCalledTimes(4);
  } finally {
    now.mockRestore();
    cache.close();
    rmSync(directory, { recursive: true });
  }
});

it('limits persistent results and keeps temporary misses out of SQLite', () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-notes-'));
  let cache = notesCache(directory, 2);
  try {
    for (const id of ['first', 'second', 'third']) {
      cache.set(id, { note: id, lookups: [{ source: 'Gemini', at: Date.now(), outcome: 'Notes found' }] });
    }
    cache.set('miss', { lookups: [{ source: 'Wikipedia', at: Date.now(), outcome: 'No match' }] });
    expect(cache.get('miss')).toBeDefined();
    cache.close();
    cache = notesCache(directory, 2);
    expect(cache.get('miss')).toBeUndefined();
    expect(cache.get('first')).toBeUndefined();
    expect(cache.get('second')?.note).toBe('second');
    expect(cache.get('third')?.note).toBe('third');
  } finally {
    cache.close();
    rmSync(directory, { recursive: true });
  }
});

it('uses the Daft Punk duo biography when the song has no article and generation is unavailable', async () => {
  const artist = 'Daft Punk';
  const text = 'Daft Punk were a French electronic music duo.';
  const bio = () => Response.json({ query: { pages: [{ ns: 0, title: artist, extract: text }] } });
  const request = vi.fn().mockResolvedValueOnce(bio()).mockResolvedValueOnce(Response.json({ batchcomplete: true }))
    .mockResolvedValueOnce(bio()).mockResolvedValueOnce(new Response(null, { status: 503 }));
  const notes = await linerNotes(env, request, undefined, vi.fn())!({ artist, title: 'Example', album: '' });
  expect(notes).toMatchObject({ excerpt: true, facts: [{ topic: 'Artist', text, article: artist }] });
  expect(request.mock.calls[3][0]).toContain('generativelanguage.googleapis.com');
});

it('applies live music overrides before reading caches and restores the environment default', async () => {
  const config = { ...env, HOMECALENDAR_MUSICBRAINZ_CONTACT: 'test@example.org', HOMECALENDAR_GEMINI_LINER_NOTES: '0' };
  const settings = musicDefaults(config);
  const read = vi.fn().mockResolvedValue({ count: 0, recordings: [] });
  const request = vi.fn().mockResolvedValueOnce(article()).mockResolvedValueOnce(generation(extract));
  const lookup = linerNotes(config, request, read, vi.fn(), undefined, () => settings)!;
  expect((await lookup(track)).lookups).toMatchObject([{ source: 'MusicBrainz' }]);
  expect(request).not.toHaveBeenCalled();
  settings.overrides = { gemini: 'on', musicBrainz: 'off' };
  settings.revision++;
  expect(await lookup(track)).toMatchObject({ note, lookups: [{ source: 'Gemini' }] });
  settings.overrides.gemini = 'default';
  settings.revision++;
  expect(await lookup(track)).toEqual({});
  settings.overrides.gemini = 'on';
  settings.revision++;
  expect(await lookup(track)).toMatchObject({ note, lookups: [{ source: 'Gemini', cached: true }] });
  expect(request).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenCalledTimes(1);
});
