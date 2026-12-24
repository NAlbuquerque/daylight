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

it('adds sourced sleeve facts on demand without losing credits or accepting unsupported chart numbers', async () => {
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
  expect(await lookup(track)).toMatchObject({ moreAvailable: true, credits: ['Produced by Sam'] });
  expect(request).not.toHaveBeenCalled();
  const result = await lookup(track, true);
  expect(result).toMatchObject({ credits: ['Produced by Sam'], facts: [{ topic: 'Charts', text: chart, article: track.title }] });
  expect(await lookup(track, true)).toEqual({ ...result, lookups: result.lookups?.map(entry => ({ ...entry, cached: true })) });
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
