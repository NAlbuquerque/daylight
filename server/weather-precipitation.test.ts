import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openPrecipitationMaps } from './weather-precipitation';

const minute = 60_000;
const run = Date.parse('2026-12-22T22:00Z');
const bounds = [-8400000, 4700000, -8120000, 5015000];

function timing(lead: number, init = run) {
  return Response.json({
    model_init_utc: new Date(init).toISOString(), forecast_minute: lead,
    model_forecast_utc: new Date(init + lead * minute).toISOString(),
  });
}

const png = () => new Response('image', { headers: { 'Content-Type': 'image/png' } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(run + 126 * minute);
});
afterEach(() => { vi.useRealTimers(); });

it('shares forecast discovery and time-checked maps across viewers, using minutes from the run', async () => {
  const provider = vi.fn<typeof fetch>().mockResolvedValueOnce(timing(1080))
    .mockResolvedValueOnce(png()).mockResolvedValueOnce(timing(135));
  const maps = openPrecipitationMaps(provider);
  const [catalog, duplicate] = await Promise.all([maps.frames(), maps.frames()]);
  expect(duplicate).toEqual(catalog);
  expect(catalog.frames).toHaveLength(48);
  expect(catalog.frames?.[0]).toBe(run + 135 * minute);
  expect(catalog.frames?.at(-1)).toBe(run + 840 * minute);
  expect(provider).toHaveBeenCalledTimes(1);

  const image = () => maps.image(run + 135 * minute, run, bounds, 900);
  const results = await Promise.all([image(), image()]);
  expect(results).toEqual([Buffer.from('image'), Buffer.from('image')]);
  expect(await image()).toEqual(results[0]);
  expect(provider).toHaveBeenCalledTimes(3);
  const query = new URL(String(provider.mock.calls[1][0])).searchParams;
  expect(query.get('LAYERS')).toBe('refp_0135');
  expect(query.get('BBOX')).toBe(bounds.join(','));
  expect(query.get('HEIGHT')).toBe('900');
  expect(query.get('SRS')).toBe('EPSG:3857');
  expect(String(provider.mock.calls[2][0])).toContain('refp_0135.json');

  for (const lead of [120, 134, 855]) expect(await maps.image(run + lead * minute, run, bounds, 900)).toBeUndefined();
  expect(await maps.image(run + 135 * minute, run - 60 * minute, bounds, 900)).toBeUndefined();
  expect(provider).toHaveBeenCalledTimes(3);
});

it('rejects a layer that switched runs, then recovers at the same valid time', async () => {
  const newer = run + 60 * minute;
  const provider = vi.fn<typeof fetch>().mockResolvedValueOnce(timing(1080))
    .mockResolvedValueOnce(png()).mockResolvedValueOnce(timing(135, newer))
    .mockResolvedValueOnce(timing(1080, newer)).mockResolvedValueOnce(png()).mockResolvedValueOnce(timing(75, newer));
  const maps = openPrecipitationMaps(provider);
  const valid = run + 135 * minute;
  expect(await maps.image(valid, run, bounds, 900)).toBeUndefined();
  expect((await maps.frames()).run).toBe(newer);
  expect(await maps.image(valid, newer, bounds, 900)).toEqual(Buffer.from('image'));
  expect(String(provider.mock.calls[4][0])).toContain('refp_0075');
});

it('backs off on an outage or stale run and retries failed image reads without caching errors', async () => {
  const provider = vi.fn<typeof fetch>().mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce(timing(1080, run - 180 * minute)).mockResolvedValueOnce(timing(1080))
    .mockResolvedValueOnce(new Response('<error/>')).mockResolvedValueOnce(png()).mockResolvedValueOnce(timing(135));
  const maps = openPrecipitationMaps(provider);
  expect(await maps.frames()).toEqual({ status: 'offline' });
  expect(await maps.frames()).toEqual({ status: 'offline' });
  expect(provider).toHaveBeenCalledTimes(1);
  vi.setSystemTime(Date.now() + minute);
  expect(await maps.frames()).toEqual({ status: 'offline' });
  vi.setSystemTime(Date.now() + minute);
  expect((await maps.frames()).status).toBe('ready');
  const image = () => maps.image(run + 135 * minute, run, bounds, 900);
  expect(await image()).toBeUndefined();
  expect(await image()).toEqual(Buffer.from('image'));
  expect(provider).toHaveBeenCalledTimes(6);
});
