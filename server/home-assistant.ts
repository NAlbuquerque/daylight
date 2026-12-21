import { cameraStills, doorMonitor, type openDeliveries, readCameraBody, signalCamera } from './front-door.ts';
import { pipeline } from 'node:stream/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { thermostatHistoryMs, type HomeLight, type HomeReading, type HomeSnapshot, type ThermostatActivity, type ThermostatHistory } from '../src/modules/home/types.ts';
import { onThisDevice } from './device-access.ts';

const entityPattern = /^(sensor|climate|light)\.[a-z0-9_]+$/;
const accessHeader = 'x-daylight-home';

type Environment = {
  HOMECALENDAR_HOME_ASSISTANT_URL?: string;
  HOMECALENDAR_HOME_ASSISTANT_TOKEN?: string;
  HOMECALENDAR_HOME_ASSISTANT_ENTITIES?: string;
  HOMECALENDAR_FRONT_DOOR_CAMERA?: string;
  HOMECALENDAR_DOORBELL_ENTITY?: string;
};

function readConfig(env: Environment) {
  const token = env.HOMECALENDAR_HOME_ASSISTANT_TOKEN?.trim();
  const ids = [...new Set(env.HOMECALENDAR_HOME_ASSISTANT_ENTITIES?.split(',').map((id) => id.trim()).filter((id) => entityPattern.test(id)))];
  const camera = env.HOMECALENDAR_FRONT_DOOR_CAMERA?.trim();
  const doorbell = env.HOMECALENDAR_DOORBELL_ENTITY?.trim();
  const cameraId = camera && /^camera\.[a-z0-9_]+$/.test(camera) ? camera : undefined;
  const bellId = doorbell && /^(binary_sensor|event)\.[a-z0-9_]+$/.test(doorbell) ? doorbell : undefined;
  if (!env.HOMECALENDAR_HOME_ASSISTANT_URL || !token || (!ids.length && !cameraId)) return;
  try {
    const url = new URL(env.HOMECALENDAR_HOME_ASSISTANT_URL);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return;
    return { base: url.href.replace(/\/$/, ''), token, ids, cameraId, bellId };
  } catch {
    return undefined;
  }
}

export function homeAssistantSetup(env: Environment) {
  const config = readConfig(env);
  return { configured: !!config, camera: !!config?.cameraId, doorbell: !!config?.cameraId && !!config.bellId };
}

function object(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
}

function numeric(value: unknown) {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) ? number : null;
}

function celsius(value: unknown, unit: unknown) {
  const number = numeric(value);
  if (number === null) return null;
  if (unit === '°C') return number;
  if (unit === '°F') return (number - 32) / 1.8;
  if (unit === 'K') return number - 273.15;
  return null;
}

function normalizeThermostatHistory(payload: unknown, id: string, unit: unknown, start: number, end: number) {
  if (!Array.isArray(payload) || payload.some((series) => !Array.isArray(series))) throw new Error('Invalid thermostat history');
  const states = payload.flatMap((series: unknown[]) => series).flatMap((entry: unknown) => {
    const { entity_id, state, attributes, last_updated, last_changed } = object(entry);
    const timestamp = last_updated ?? last_changed;
    const at = typeof timestamp === 'string' ? Date.parse(timestamp) : NaN;
    if (entity_id !== id || typeof state !== 'string' || !Number.isFinite(at) || at > end) return [];
    const available = state !== 'unknown' && state !== 'unavailable';
    const attrs = object(attributes);
    const value = available ? celsius(attrs.current_temperature, unit) : null;
    const action = available ? attrs.hvac_action : undefined;
    return [{ at, value, action }];
  }).sort((left, right) => left.at - right.at);

  // Sample the last reported temperature every five minutes, retaining unavailable readings as gaps.
  const interval = 5 * 60_000;
  let next = 0;
  let value: number | null = null;
  const temperatures = Array.from({ length: (end - start) / interval + 1 }, (_, index) => {
    const at = start + index * interval;
    while (next < states.length && states[next].at <= at) value = states[next++].value;
    return value;
  });

  const activity: ThermostatActivity[] = [];
  states.forEach(({ at, action }, index) => {
    if (action !== 'heating' && action !== 'cooling') return;
    const from = Math.max(start, at);
    const to = states[index + 1]?.at ?? end;
    if (from >= to) return;
    const previous = activity.at(-1);
    if (previous?.action === action && previous.end === from) previous.end = to;
    else activity.push({ start: from, end: to, action });
  });
  return { end, temperatures, activity };
}

function normalize(id: string, payload: unknown, climateUnit: unknown, room: unknown): HomeLight | HomeReading | undefined {
  const { state, attributes } = object(payload);
  const attrs = object(attributes);
  const friendlyName = attrs.friendly_name;
  const name = typeof friendlyName === 'string' && friendlyName.trim()
    ? friendlyName : id.slice(id.indexOf('.') + 1).replaceAll('_', ' ');

  const device = { id, name, ...(typeof room === 'string' && room.trim() && { room }) };
  if (id.startsWith('light.')) return { ...device, on: state === 'on' ? true : state === 'off' ? false : null };
  const available = typeof state === 'string' && state !== 'unavailable' && state !== 'unknown';
  if (id.startsWith('climate.')) {
    return {
      ...device,
      kind: 'thermostat',
      value: available ? celsius(attrs.current_temperature, climateUnit) : null,
      target: available ? celsius(attrs.temperature, climateUnit) : null,
      mode: available ? typeof attrs.hvac_action === 'string' ? attrs.hvac_action : state : undefined,
    };
  }
  if (attrs.device_class === 'temperature') {
    return { ...device, kind: 'temperature', value: celsius(state, attrs.unit_of_measurement) };
  }
  if (attrs.device_class === 'humidity' && attrs.unit_of_measurement === '%') {
    const value = numeric(state);
    return { ...device, kind: 'humidity', value: value !== null && value >= 0 && value <= 100 ? value : null };
  }
}

export function openHomeAssistantRoute(env: Environment, requestProvider: typeof fetch = fetch, deliveries?: ReturnType<typeof openDeliveries>) {
  const config = readConfig(env);
  const lightIds = new Set(config?.ids.filter((id) => id.startsWith('light.')));
  const thermostatIds = new Set(config?.ids.filter((id) => id.startsWith('climate.')));

  async function request(path: string, init?: RequestInit) {
    if (!config) throw new Error('Home Assistant is not configured');
    const response = await requestProvider(config.base + '/api/' + path, {
      ...init,
      headers: { Authorization: `Bearer ${config.token}`, ...(init?.body && { 'Content-Type': 'application/json' }) },
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error('Home Assistant request failed');
    return response;
  }

  let rooms: { until: number; lookup: Promise<unknown[]> } | undefined;
  function readRooms(ids: string[]) {
    if (rooms && rooms.until > Date.now()) return rooms.lookup;
    const lookups = ids.map((id) => `area_name('${id}')`).join(', ');
    const lookup = request('template', {
      method: 'POST', body: JSON.stringify({ template: `{{ [${lookups}] | to_json }}` }),
    }).then(async (response) => {
      const result: unknown = await response.json();
      return Array.isArray(result) ? result : [];
    }).catch(() => []);
    rooms = { until: Date.now() + 5 * 60_000, lookup };
    return lookup;
  }

  let temperatureUnit: { until: number; lookup: Promise<unknown> } | undefined;
  function readTemperatureUnit() {
    if (temperatureUnit && temperatureUnit.until > Date.now()) return temperatureUnit.lookup;
    const lookup = request('config').then(async (response) => object(object(await response.json()).unit_system).temperature);
    temperatureUnit = { until: Date.now() + 5 * 60_000, lookup };
    void lookup.catch(() => { if (temperatureUnit?.lookup === lookup) temperatureUnit = undefined; });
    return lookup;
  }

  const histories = new Map<string, { until: number; lookup: Promise<ThermostatHistory> }>();
  function readThermostatHistory(id: string) {
    const end = Date.now();
    const cached = histories.get(id);
    if (cached && cached.until > end) return cached.lookup;
    const start = end - thermostatHistoryMs;
    const query = new URLSearchParams({ filter_entity_id: id, end_time: new Date(end).toISOString(), significant_changes_only: '0' });
    const lookup = Promise.all([
      request(`history/period/${new Date(start).toISOString()}?${query}`).then((response) => response.json() as Promise<unknown>),
      readTemperatureUnit(),
    ]).then(([history, unit]) => normalizeThermostatHistory(history, id, unit, start, end));
    histories.set(id, { until: end + 60_000, lookup });
    return lookup;
  }

  async function snapshot(): Promise<HomeSnapshot> {
    if (!config) return { status: 'unconfigured' };
    const [entities, climateUnit, areas] = await Promise.all([
      Promise.allSettled(config.ids.map(async (id) => (await request('states/' + id)).json() as Promise<unknown>)),
      thermostatIds.size ? readTemperatureUnit().catch(() => undefined) : undefined,
      readRooms(config.ids),
    ]);
    if (entities.length && entities.every((entity) => entity.status === 'rejected')) return { status: 'offline' };
    const readings: HomeReading[] = [];
    const lights: HomeLight[] = [];
    for (const [index, entity] of entities.entries()) {
      const item = normalize(config.ids[index], entity.status === 'fulfilled' ? entity.value : undefined, climateUnit, areas[index]);
      if (item && 'on' in item) lights.push(item);
      else if (item) readings.push(item);
    }
    return { status: 'ready', readings, lights };
  }

  let currentSnapshot: { lookup: Promise<HomeSnapshot>; until: number } | undefined;
  function readSnapshot() {
    if (currentSnapshot && currentSnapshot.until > Date.now()) return currentSnapshot.lookup;
    const entry = { lookup: snapshot(), until: Infinity };
    currentSnapshot = entry;
    void entry.lookup.then((value) => {
      entry.until = Date.now() + (value.status === 'ready' ? 3_000 : 0);
    }, () => { if (currentSnapshot === entry) currentSnapshot = undefined; });
    return entry.lookup;
  }

  let hlsRoot: string | undefined;
  let pendingStream: Promise<string> | undefined;
  const hlsAsset = /^(?:master_playlist\.m3u8|playlist\.m3u8|init\.mp4|segment\/\d+(?:\.\d+)?\.m4s)$/;

  function startCameraStream(connection: NonNullable<typeof config>) {
    return new Promise<string>((resolve, reject) => {
      const socket = new WebSocket(connection.base.replace(/^http/, 'ws') + '/api/websocket');
      const timer = setTimeout(() => socket.close(), 8000);
      socket.addEventListener('error', () => socket.close());
      socket.addEventListener('close', () => {
        clearTimeout(timer);
        reject(new Error('Home Assistant video unavailable'));
      });
      socket.addEventListener('message', ({ data }) => {
        try {
          const message = JSON.parse(String(data));
          if (message.type === 'auth_required') socket.send(JSON.stringify({ type: 'auth', access_token: connection.token }));
          if (message.type === 'auth_ok') socket.send(JSON.stringify({
            id: 1, type: 'camera/stream', entity_id: connection.cameraId, format: 'hls',
          }));
          if (message.type === 'auth_invalid' || message.id === 1) {
            const root = typeof message.result?.url === 'string'
              && /^\/api\/hls\/[a-f0-9]+\//.exec(message.result.url)?.[0];
            if (message.success && root && message.result.url === root + 'master_playlist.m3u8') resolve(root);
            socket.close();
          }
        } catch {
          socket.close();
        }
      });
    });
  }

  async function hlsFeed(connection: NonNullable<typeof config>, query: URLSearchParams, response: ServerResponse) {
    const asset = query.get('asset') ?? 'master_playlist.m3u8';
    const fullSegments = query.get('segments') === 'full';
    if (!hlsAsset.test(asset)) {
      response.writeHead(404).end();
      return;
    }
    const controller = new AbortController();
    response.once('close', () => controller.abort());
    try {
      if (asset === 'master_playlist.m3u8') {
        pendingStream ??= startCameraStream(connection).finally(() => { pendingStream = undefined; });
        hlsRoot = await pendingStream;
      }
      if (!hlsRoot) throw new Error('Home Assistant video has not started');
      const upstream = new URL(connection.base + hlsRoot + asset);
      for (const key of ['_HLS_msn', '_HLS_part', '_HLS_skip']) {
        const value = query.get(key);
        if (value !== null) upstream.searchParams.set(key, value);
      }
      const source = await requestProvider(upstream, {
        redirect: 'error',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
      });
      if (!source.ok || !source.body) {
        await source.body?.cancel();
        throw new Error('Home Assistant video asset unavailable');
      }
      const playlist = asset.endsWith('.m3u8');
      const headers = {
        'Content-Type': playlist ? 'application/vnd.apple.mpegurl' : 'video/mp4',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      };
      if (playlist) {
        const rewrite = (uri: string) => {
          const path = uri.replace(/^\.\//, '');
          if (!hlsAsset.test(path)) throw new Error('Unsupported Home Assistant video asset');
          const mode = fullSegments && path.endsWith('.m3u8') ? '&segments=full' : '';
          return '/api/home-assistant?camera-feed=hls&asset=' + encodeURIComponent(path) + mode;
        };
        const lines = (await source.text()).split(/\r?\n/);
        const manifest = lines.filter((line) =>
          !fullSegments || !/^#EXT-X-(?:PART(?:-INF)?|PRELOAD-HINT|SERVER-CONTROL|RENDITION-REPORT|START):/.test(line),
        ).map((line) =>
          !line || line.startsWith('#')
            ? line.replace(/URI="([^"]+)"/g, (_, path: string) => 'URI="' + rewrite(path) + '"')
            : rewrite(line),
        ).join('\n');
        response.writeHead(200, headers).end(manifest);
      } else {
        response.writeHead(200, headers);
        await pipeline(source.body, response);
      }
    } catch {
      if (!response.headersSent && !response.destroyed) response.writeHead(502).end();
      else response.destroy();
    }
  }

  async function cameraStream(connection: NonNullable<typeof config>, response: ServerResponse) {
    const controller = new AbortController();
    response.once('close', () => controller.abort());
    try {
      const source = await requestProvider(connection.base + '/api/camera_proxy_stream/' + connection.cameraId, {
        headers: { Authorization: `Bearer ${connection.token}` },
        redirect: 'error',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(300_000)]),
      });
      const type = source.headers.get('content-type');
      const supported = /^multipart\/x-mixed-replace\s*;/i;
      if (!source.ok || !source.body || !type || !supported.test(type)) {
        await source.body?.cancel();
        response.writeHead(502).end();
        return;
      }
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      await pipeline(source.body, response);
    } catch {
      if (!response.headersSent && !response.destroyed) response.writeHead(502).end();
      else response.destroy();
    }
  }

  const still = config?.cameraId && cameraStills(config, requestProvider);
  const door = config?.bellId && still ? doorMonitor(config, config.bellId, deliveries, request, still) : undefined;

  return async (incoming: IncomingMessage, response: ServerResponse) => {
    function send(status: number, data: HomeSnapshot | ThermostatHistory) {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
    }

    const query = new URLSearchParams(incoming.url?.split('?')[1]);
    if (query.has('camera-feed') || query.has('doorbell')) {
      if (!onThisDevice(incoming) || incoming.headers['sec-fetch-site'] !== 'same-origin') {
        response.writeHead(403).end();
        return;
      }
      if (!config?.cameraId || (query.has('doorbell') && !config.bellId)) {
        response.writeHead(404).end();
        return;
      }
      const feed = query.get('camera-feed');
      const at = Number(query.get('at'));
      const camera = config.cameraId;
      if (incoming.method === 'POST') {
        if (incoming.headers.origin !== 'http://' + incoming.headers.host || incoming.headers[accessHeader] !== '1') {
          response.writeHead(403).end();
          return;
        }
        if (feed === 'webrtc') return signalCamera(config, incoming, response);
        let saved = false;
        if (deliveries && door && Number.isSafeInteger(at)) {
          if (feed === 'collect') saved = deliveries.collect(camera, at);
          if (feed === 'delivery' && door.canCapture(at)) {
            try {
              const jpeg = await readCameraBody(incoming, 1_000_000);
              if (jpeg[0] === 255 && jpeg[1] === 216 && jpeg[2] === 255) saved = deliveries.save(camera, at, jpeg, 'image/jpeg');
            } catch { /* An interrupted capture leaves the package indicator intact. */ }
          }
        }
        if (saved) door?.update();
        response.writeHead(saved ? 204 : 409).end();
        return;
      }
      if (incoming.method !== 'GET') { response.writeHead(405).end(); return; }
      if (query.has('doorbell') && door) door.listen(response);
      else if (feed === 'hls') await hlsFeed(config, query, response);
      else if (feed === 'stream') await cameraStream(config, response);
      else {
        try {
          const frame = feed === 'delivery' && Number.isSafeInteger(at) ? deliveries?.photo(camera, at) : undefined;
          const image = frame ? { bytes: frame.photo, type: frame.mime } : feed === 'snapshot' && still ? await still() : undefined;
          if (!image) { response.writeHead(404).end(); return; }
          response.writeHead(200, { 'Content-Type': image.type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(image.bytes);
        } catch { response.writeHead(502).end(); }
      }
      return;
    }

    if (!onThisDevice(incoming, accessHeader)) return send(403, { status: 'wall-only' });
    if (incoming.method === 'GET' && query.has('thermostat-history')) {
      const id = query.get('thermostat-history') ?? '';
      if (!thermostatIds.has(id)) {
        response.writeHead(404, { 'Cache-Control': 'no-store' }).end();
        return;
      }
      try {
        send(200, await readThermostatHistory(id));
      } catch {
        send(502, { status: 'offline' });
      }
      return;
    }
    if (incoming.method === 'GET' && query.has('camera-config')) {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        .end(JSON.stringify({ enabled: !!config?.cameraId, doorbell: !!config?.cameraId && !!config.bellId }));
      return;
    }
    if (incoming.method === 'GET') return send(200, await readSnapshot());
    if (incoming.method !== 'POST') {
      response.writeHead(405, { Allow: 'GET, POST' }).end();
      return;
    }
    if (incoming.headers.origin !== `http://${incoming.headers.host}`) return send(403, { status: 'wall-only' });
    if (!config) return send(503, { status: 'unconfigured' });

    const ids = [...new Set(query.getAll('light'))];
    const action = query.get('action');
    if (!ids.length || !ids.every((id) => lightIds.has(id)) || (action !== 'on' && action !== 'off')) {
      response.writeHead(400).end();
      return;
    }
    try {
      const result = await request('services/light/turn_' + action, {
        method: 'POST', body: JSON.stringify({ entity_id: ids.length === 1 ? ids[0] : ids }),
      });
      currentSnapshot = undefined;
      await result.body?.cancel();
      send(200, await readSnapshot());
    } catch {
      send(502, { status: 'offline' });
    }
  };
}
