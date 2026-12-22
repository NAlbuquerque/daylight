import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, it, vi } from 'vitest';
import { openWeatherRadar, readRadarFrames } from './weather-radar';

it('limits radar playback to recent ordered observations', () => {
  const now = 1796361000000;
  const frame = (time: number, id: number) => ({ attributes: { idp_validtime: time, objectid: id } });
  expect(readRadarFrames({ features: [
    frame(now - 60_000, 1), frame(now - 12 * 60_000, 2), frame(now - 90 * 60_000, 3),
    frame(now - 60_000, 4), frame(now + 300_000, 5),
  ] }, now)).toEqual([{ time: now - 12 * 60_000, id: 2 }, { time: now - 60_000, id: 4 }]);
});

it('only proxies known radar frames for the configured map extent', async () => {
  const time = Date.now() - 60_000;
  const provider = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/query')) return Response.json({ features: [{ attributes: { idp_validtime: time, objectid: 42 } }] });
    return new Response('png', { headers: { 'Content-Type': 'image/png' } });
  });
  const radar = openWeatherRadar({ latitude: 40.42, longitude: -74.36 }, provider);
  const server = createServer((request, response) =>
    void radar(new URL(request.url ?? '/', 'http://localhost').searchParams, response)).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
    const path = `http://127.0.0.1:${address.port}/api/weather?radar=`;
    expect(await (await fetch(path + 'frames')).json()).toEqual({ status: 'ready', frames: [time] });
    expect((await fetch(path + 'image&time=' + (time - 1000))).status).toBe(404);
    expect((await fetch(path + 'image&time=' + time)).headers.get('content-type')).toBe('image/png');
    const local = await fetch(path + 'basemap');
    expect(local.headers.get('content-type')).toBe('image/svg+xml');
    expect(await local.text()).toContain('<path');
    expect(await (await fetch(path + 'labels')).text()).toContain('Trenton');
    expect(provider).toHaveBeenCalledTimes(2);
    const regional = await fetch(path + 'basemap&zoom=regional&view=portrait');
    expect(await regional.text()).toContain('viewBox="0 0 800 900"');
    await fetch(path + 'image&zoom=regional&view=portrait&time=' + time);
    expect(provider).toHaveBeenCalledTimes(3);
    const radarParams = new URL(String(provider.mock.calls[1][0])).searchParams;
    const regionalParams = new URL(String(provider.mock.calls[2][0])).searchParams;
    expect(radarParams.get('mosaicRule')).toContain('"lockRasterIds":[42]');
    expect(regionalParams.get('size')).toBe('800,900');
    expect(radarParams.get('size')).toBe('800,450');
    const [west, south, east, north] = regionalParams.get('bbox')!.split(',').map(Number);
    expect(east - west).toBeCloseTo(960000);
    expect(north - south).toBeCloseTo(1080000);
    expect(radarParams.get('imageSR')).toBe('3857');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
