import type { ServerResponse } from 'node:http';
import { weatherRecord as record } from './weather-alerts.ts';

const radarService = 'https://mapservices.weather.noaa.gov/eventdriven/rest/services/radar/radar_base_reflectivity_time/ImageServer';
const basemapService = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/export';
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

function exportParams({ latitude, longitude }: Coordinates) {
  const radius = 6378137;
  const toRadians = Math.PI / 180;
  const x = radius * longitude * toRadians;
  const y = radius * Math.log(Math.tan(Math.PI / 4 + latitude * toRadians / 2));
  const halfWidth = 140_000;
  const halfHeight = 78_750;
  return new URLSearchParams({
    bbox: [x - halfWidth, y - halfHeight, x + halfWidth, y + halfHeight].join(','),
    bboxSR: '3857', imageSR: '3857', size: '800,450', transparent: 'true', format: 'png32', f: 'image',
  });
}

export function openWeatherRadar(location: Coordinates | null, requestProvider: typeof fetch) {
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
      if (action === 'frames') send({ status: 'unavailable' });
      else response.writeHead(404).end();
      return;
    }
    if (action === 'frames') {
      const frames = await getFrames();
      send({ status: frames.length ? 'ready' : 'offline', frames: frames.map(({ time }) => time) });
      return;
    }
    const params = exportParams(location);
    let url = basemapService;
    if (action === 'image' && /^\d{13}$/.test(query.get('time') ?? '')) {
      const time = Number(query.get('time'));
      const frame = cache?.frames.find((item) => item.time === time) ??
        (await getFrames()).find((item) => item.time === time);
      if (!frame || frame.time < Date.now() - 2 * hour) return void response.writeHead(404).end();
      url = radarService + '/exportImage';
      params.set('mosaicRule', JSON.stringify({ mosaicMethod: 'esriMosaicLockRaster', lockRasterIds: [frame.id] }));
    } else if (action !== 'basemap') {
      response.writeHead(404).end();
      return;
    }
    try {
      const source = await requestProvider(`${url}?${params}`, {
        signal: AbortSignal.timeout(8000), redirect: 'error',
      });
      if (source.ok && source.headers.get('content-type')?.startsWith('image/png')) {
        const image = Buffer.from(await source.arrayBuffer());
        response.writeHead(200, {
          'Content-Type': 'image/png', 'X-Content-Type-Options': 'nosniff',
          'Cache-Control': action === 'basemap' ? 'private, max-age=43200' : 'private, max-age=3600',
        }).end(image);
        return;
      }
      await source.body?.cancel();
    } catch { /* A failed frame is handled by the player. */ }
    response.writeHead(502).end();
  };
}
