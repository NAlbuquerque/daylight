import type { ServerResponse } from 'node:http';
import { weatherRecord as record } from './weather-alerts.ts';
import { openPrecipitationMaps } from './weather-precipitation.ts';
import { radarMap } from './radar-map.ts';

const radarService = 'https://mapservices.weather.noaa.gov/eventdriven/rest/services/radar/radar_base_reflectivity_time/ImageServer';

const hour = 60 * 60_000;
const refreshMs = 5 * 60_000;

type RadarFrame = { time: number; id: number };
type Coordinates = { latitude: number; longitude: number };

export function readRadarFrames(data: unknown, now = Date.now()): RadarFrame[] {
  const { features } = record(data);
  if (!Array.isArray(features)) return [];
  const frames = features.flatMap((feature): RadarFrame[] => {
    const { idp_validtime: time, objectid: id } = record(record(feature).attributes);
    return typeof time === 'number' && Number.isSafeInteger(time) && time > now - 2 * hour && time <= now + 60_000
      && typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? [{ time, id }] : [];
  }).sort((a, b) => a.time - b.time);
  const latest = frames.at(-1)?.time ?? now;
  return [...new Map(frames.filter(({ time }) => time >= latest - hour).map((frame) => [frame.time, frame])).values()].slice(-14);
}

function extent({ latitude, longitude }: Coordinates, regional: boolean, height: number) {
  const radius = 6378137;
  const toRadians = Math.PI / 180;
  const x = radius * longitude * toRadians;
  const y = radius * Math.log(Math.tan(Math.PI / 4 + latitude * toRadians / 2));
  const halfWidth = regional ? 480_000 : 140_000;
  const halfHeight = halfWidth * height / 800;
  return [x - halfWidth, y - halfHeight, x + halfWidth, y + halfHeight];
}

export function openWeatherRadar(location: Coordinates | null, requestProvider: typeof fetch, warn?: (message: string) => void) {
  const precipitation = openPrecipitationMaps(requestProvider, warn);
  const supported = location && location.latitude >= 24 && location.latitude <= 50
    && location.longitude >= -125 && location.longitude <= -66;
  let cache: { frames: RadarFrame[]; expires: number } | undefined;
  let pending: Promise<RadarFrame[]> | undefined;
  async function refresh() {
    try {
      const query = new URLSearchParams({
        where: "idp_subset='CONUS'", outFields: 'idp_validtime,objectid', orderByFields: 'idp_validtime DESC',
        resultRecordCount: '20', returnGeometry: 'false', f: 'json',
      });
      const response = await requestProvider(`${radarService}/query?${query}`, { signal: AbortSignal.timeout(5000) });
      if (response.ok) {
        const frames = readRadarFrames(await response.json());
        cache = { frames, expires: Date.now() + (frames.length ? refreshMs : 60_000) };
        return frames;
      }
    } catch { /* The weather station can display its other readings. */ }
    const frames = cache?.frames.filter(({ time }) => time > Date.now() - 2 * hour) ?? [];
    cache = { frames, expires: Date.now() + 60_000 };
    return frames;
  }

  function getFrames() {
    return cache && cache.expires > Date.now() ? cache.frames
      : (pending ??= refresh().finally(() => { pending = undefined; }));
  }

  return async (query: URLSearchParams, response: ServerResponse) => {
    function send(data: unknown) {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
    }
    const action = query.get('radar');
    if (!supported || !location) {
      if (action === 'frames' || action === 'forecast') send({ status: 'unavailable' });
      else response.writeHead(404).end();
      return;
    }
    if (action === 'forecast') return send(await precipitation.frames());
    if (action === 'frames') {
      const frames = await getFrames();
      send({ status: frames.length ? 'ready' : 'offline', frames: frames.map(({ time }) => time) });
      return;
    }
    const height = query.get('view') === 'portrait' ? 900 : 450;
    const bounds = extent(location, query.get('zoom') === 'regional', height);
    if (action === 'basemap' || action === 'labels') {
      response.writeHead(200, {
        'Content-Type': 'image/svg+xml', 'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'", 'Cache-Control': 'private, max-age=43200',
      }).end(radarMap(bounds, action === 'labels'));
      return;
    }
    if (action === 'prediction') {
      const time = Number(query.get('time'));
      const run = Number(query.get('run'));
      const image = await precipitation.image(time, run, bounds, height);
      if (image) {
        response.writeHead(200, {
          'Content-Type': 'image/png', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=1800',
          'X-Forecast-Run': String(image.run),
        }).end(image.image);
      } else response.writeHead(503, { 'Cache-Control': 'no-store' }).end();
      return;
    }
    const params = new URLSearchParams({
      bbox: bounds.join(','), bboxSR: '3857', imageSR: '3857', size: `800,${height}`, transparent: 'true', format: 'png32', f: 'image',
    });
    if (action === 'image' && /^\d{13}$/.test(query.get('time') ?? '')) {
      const time = Number(query.get('time'));
      const frame = cache?.frames.find((item) => item.time === time) ??
        (await getFrames()).find((item) => item.time === time);
      if (!frame || frame.time < Date.now() - 2 * hour) return void response.writeHead(404).end();
      params.set('mosaicRule', JSON.stringify({ mosaicMethod: 'esriMosaicLockRaster', lockRasterIds: [frame.id] }));
    } else {
      response.writeHead(404).end();
      return;
    }
    try {
      const source = await requestProvider(`${radarService}/exportImage?${params}`, {
        signal: AbortSignal.timeout(8000), redirect: 'error',
      });
      if (source.ok && source.headers.get('content-type')?.startsWith('image/png')) {
        const image = Buffer.from(await source.arrayBuffer());
        response.writeHead(200, {
          'Content-Type': 'image/png', 'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, max-age=3600',
        }).end(image);
        return;
      }
      await source.body?.cancel();
    } catch { /* A failed frame is handled by the player. */ }
    response.writeHead(502).end();
  };
}
