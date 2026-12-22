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
  const lookup = linerNotes({ ...env, HOMECALENDAR_MUSICBRAINZ_CONTACT: 'test@example.org' }, request)!;
  const expected = { note, article: track.title };
  expect(await Promise.all([lookup(track), lookup(track)])).toEqual([expected, expected]);
  expect(await lookup(track)).toEqual(expected);
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls[1][1].headers).not.toHaveProperty('x-goog-api-key');
  expect(request.mock.calls[2][1].headers['x-goog-api-key']).toBe('test');
});

it('rejects fabricated evidence and retries failed requests after the cooldown', async () => {
  const request = vi.fn().mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(article()).mockResolvedValueOnce(generation('A different quotation.'));
  const lookup = linerNotes(env, request)!;
  vi.useFakeTimers();
  try {
    await expect(lookup(track)).rejects.toThrow('offline');
    vi.advanceTimersByTime(15000);
    expect(await lookup(track)).toEqual({});
    expect(request).toHaveBeenCalledTimes(3);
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
  expect(await lookup(track)).toEqual({ moreAvailable: true, credits: ['Produced by Sam'] });
  expect(request).not.toHaveBeenCalled();
  const result = await lookup(track, true);
  expect(result).toEqual({ credits: ['Produced by Sam'], facts: [{ topic: 'Charts', text: chart, article: track.title }] });
  expect(await lookup(track, true)).toEqual(result);
  expect(request).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenCalledTimes(2);
});
