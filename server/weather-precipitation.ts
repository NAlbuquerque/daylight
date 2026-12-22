import { weatherRecord } from './weather-alerts.ts';

// Iowa Environmental Mesonet's HRRR precipitation-type WMS. Layer suffixes
// are minutes from the model run, not minutes from the current time.
// https://mesonet.agron.iastate.edu/GIS/model.phtml
const iem = 'https://mesonet.agron.iastate.edu';
const minute = 60_000;
const step = 15 * minute;
const horizon = 12 * 60 * minute;
const maxRunAge = 4 * 60 * minute;
const layer = (lead: number) => 'refp_' + String(lead).padStart(4, '0');

export function openPrecipitationMaps(requestProvider: typeof fetch) {
  let catalog: { run?: number; expires: number } | undefined;
  let pending: Promise<number | undefined> | undefined;
  const images = new Map<string, { image: Buffer; expires: number }>();
  const loading = new Map<string, Promise<Buffer | undefined>>();

  async function readRun(lead: number) {
    const url = `${iem}/data/gis/images/4326/hrrr/${layer(lead)}.json`;
    const response = await requestProvider(url, { signal: AbortSignal.timeout(4000), redirect: 'error' });
    if (!response.ok) throw Error('Forecast timing unavailable');
    const metadata = weatherRecord(await response.json());
    const run = Date.parse(String(metadata.model_init_utc));
    const valid = Date.parse(String(metadata.model_forecast_utc));
    if (metadata.forecast_minute !== lead || run % (60 * minute) !== 0 || valid !== run + lead * minute ||
      run > Date.now() || run < Date.now() - maxRunAge) throw Error('Invalid forecast timing');
    return run;
  }

  async function refresh() {
    try {
      // The last layer is published when the 18-hour run is complete.
      const run = await readRun(1080);
      catalog = { run, expires: Math.min(Date.now() + 5 * minute, run + maxRunAge) };
      return run;
    } catch {
      catalog = { expires: Date.now() + minute };
      return undefined;
    }
  }

  function getRun() {
    if (catalog && catalog.expires > Date.now()) return catalog.run;
    return pending ??= refresh().finally(() => { pending = undefined; });
  }

  async function frames() {
    const run = await getRun();
    if (run === undefined) return { status: 'offline' };
    const start = Math.floor(Date.now() / step) * step;
    return { status: 'ready', run, frames: Array.from({ length: horizon / step }, (_, i) => start + (i + 1) * step) };
  }

  async function load(run: number, time: number, bounds: number[], height: number) {
    const lead = (time - run) / minute;
    const params = new URLSearchParams({
      SERVICE: 'WMS', VERSION: '1.1.1', REQUEST: 'GetMap', LAYERS: layer(lead), STYLES: '',
      SRS: 'EPSG:3857', BBOX: bounds.join(','), WIDTH: '800', HEIGHT: String(height),
      FORMAT: 'image/png', TRANSPARENT: 'TRUE',
    });
    const response = await requestProvider(`${iem}/cgi-bin/wms/hrrr/refp.cgi?${params}`, {
      signal: AbortSignal.timeout(8000), redirect: 'error',
    });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/png')) {
      await response.body?.cancel();
      return;
    }
    const image = Buffer.from(await response.arrayBuffer());
    // WMS layers roll over individually. Never label a newer run's image
    // with the old run's valid time, even while the provider is updating.
    if (await readRun(lead) !== run) {
      if (catalog?.run === run) catalog = undefined;
      return;
    }
    return image;
  }

  async function image(time: number, run: number, bounds: number[], height: number) {
    const now = Date.now();
    if (time % step !== 0 || time <= now || time > now + horizon || run !== await getRun()) return;
    const key = [run, time, ...bounds].join(',');
    const cached = images.get(key);
    if (cached && cached.expires > now) return cached.image;
    const existing = loading.get(key);
    if (existing) return existing;
    if (loading.size >= 6) return;
    const result = load(run, time, bounds, height).then(data => {
      if (data && data.length < 1024 * 1024) {
        images.set(key, { image: data, expires: Math.min(time, now + 30 * minute) });
        if (images.size > 48) images.delete(images.keys().next().value!);
      }
      return data;
    }).catch(() => undefined).finally(() => loading.delete(key));
    loading.set(key, result);
    return result;
  }
  return { frames, image };
}
