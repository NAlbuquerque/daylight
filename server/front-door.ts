import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ModuleActivity } from './activity.ts';
import type { DatabaseSync } from 'node:sqlite';

type Connection = { base: string; token: string; cameraId?: string };
const placeholder = '39b5d8fd9977db379fcceef2398d89b17e3ece8c0a2dd6e6b8292761b330e75e';

export function cameraStills(connection: Connection, provider: typeof fetch) {
  let pending: Promise<{ bytes: Buffer; type: string }> | undefined;
  async function load() {
    const response = await provider(connection.base + '/api/camera_proxy/' + connection.cameraId, {
      headers: { Authorization: 'Bearer ' + connection.token }, redirect: 'error', signal: AbortSignal.timeout(8000),
    });
    const type = response.headers.get('content-type')?.split(';')[0];
    if (!response.ok || !response.body || !type || !/^image\/(jpeg|png|webp)$/i.test(type)) {
      await response.body?.cancel();
      throw new Error('Snapshot unavailable');
    }
    const chunks: Uint8Array[] = [];
    let length = 0;
    for await (const chunk of response.body) {
      length += chunk.length;
      if (length > 5_000_000) throw new Error('Oversized snapshot');
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    // Starling reports its error PNG as HTTP 200 image/jpeg.
    if (!length || createHash('sha256').update(bytes).digest('hex') === placeholder) throw new Error('No camera image');
    return { bytes, type };
  }
  return () => pending ??= load().finally(() => { pending = undefined; });
}

// Starling can report both edges in one update, a fraction of a millisecond
// apart. Give delivery priority within 5 ms, even across separate WS frames.
// Only delivery timestamps are exposed as photo IDs or collection tokens.
function eventOrder(at: number, waiting: boolean) {
  return waiting ? at : at - 5;
}

export function openDeliveries(database: DatabaseSync, activity?: ModuleActivity) {
  const logger = activity?.logger('home');
  function report(message: string, waiting: boolean, at: number) {
    if (!logger) return;
    try {
      logger.log('info', message, at);
      logger.resolve('front-door-package');
      if (waiting) logger.push(message, 'permanent', 'front-door-package', at);
    } catch {
      console.error('Daylight could not record package activity.');
    }
  }
  database.exec('CREATE TABLE IF NOT EXISTS front_door (id INTEGER PRIMARY KEY CHECK(id=1), camera TEXT, changed INTEGER, waiting INTEGER, photo BLOB, mime TEXT)');
  const read = database.prepare('SELECT changed, waiting, photo IS NOT NULL AS image FROM front_door WHERE camera=?');
  const record = database.prepare(`INSERT INTO front_door VALUES(1,?,?,?,NULL,NULL)
    ON CONFLICT(id) DO UPDATE SET camera=excluded.camera, changed=excluded.changed, waiting=excluded.waiting, photo=NULL, mime=NULL
    WHERE camera<>excluded.camera OR changed<excluded.changed`);
  return {
    current(camera: string) {
      const row = read.get(camera);
      return row?.waiting ? { at: Number(row.changed), image: !!row.image } : null;
    },
    event(camera: string, at: number, delivered: boolean) {
      if (!Number.isFinite(at) || !record.run(camera, eventOrder(at, delivered), Number(delivered)).changes) return false;
      report(delivered ? 'Package delivered at the front door.' : 'Package retrieved from the front door.', delivered, at);
      return true;
    },
    collect(camera: string, at: number) {
      const collected = database.prepare('UPDATE front_door SET waiting=0, photo=NULL, mime=NULL WHERE camera=? AND changed=? AND waiting=1')
        .run(camera, at).changes;
      if (collected) report('Package marked collected.', false, Date.now());
      return !!collected;
    },
    save(camera: string, at: number, bytes: Buffer, type: string) {
      return !!database.prepare('UPDATE front_door SET photo=?, mime=? WHERE camera=? AND changed=? AND waiting=1 AND photo IS NULL')
        .run(bytes, type, camera, at).changes;
    },
    photo(camera: string, at: number) {
      return database.prepare('SELECT photo, mime FROM front_door WHERE camera=? AND changed=? AND photo IS NOT NULL')
        .get(camera, at) as { photo: Uint8Array; mime: string } | undefined;
    },
  };
}

export async function readCameraBody(request: IncomingMessage, limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new Error('Request too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// The wall sends a complete local offer. Stream HA's answer and trickled candidates
// back over the same request, keeping the HA session alive until the wall hangs up.
export async function signalCamera(connection: Connection, request: IncomingMessage, response: ServerResponse) {
  let offer: string;
  try {
    offer = (await readCameraBody(request, 64_000)).toString();
    if (!offer.startsWith('v=0') || !offer.includes('m=video')) throw new Error();
  } catch {
    response.writeHead(400).end();
    return;
  }
  if (response.destroyed) return;
  const socket = new WebSocket(connection.base.replace(/^http/, 'ws') + '/api/websocket');
  const end = () => response.end();
  const timeout = setTimeout(end, 12_000);
  response.once('close', () => { clearTimeout(timeout); socket.close(); });
  response.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' });
  response.flushHeaders();
  socket.addEventListener('close', end);
  socket.addEventListener('error', end);
  socket.addEventListener('message', ({ data }) => {
    try {
      const m = JSON.parse(String(data));
      if (m.type === 'auth_required') socket.send(JSON.stringify({ type: 'auth', access_token: connection.token }));
      if (m.type === 'auth_ok') socket.send(JSON.stringify({
        id: 1, type: 'camera/webrtc/offer', entity_id: connection.cameraId, offer,
      }));
      if (m.type === 'auth_invalid' || m.success === false || m.event?.type === 'error') return end();
      if (m.event?.type === 'answer') {
        clearTimeout(timeout);
        response.write(JSON.stringify({ answer: m.event.answer }) + '\n');
      } else if (m.event?.type === 'candidate') {
        response.write(JSON.stringify({ candidate: m.event.candidate }) + '\n');
      }
    } catch { end(); }
  });
}

type Store = ReturnType<typeof openDeliveries>;
export function doorMonitor(connection: Connection, bell: string, store: Store | undefined,
  history: (path: string) => Promise<Response>, still: ReturnType<typeof cameraStills>) {
  const camera = connection.cameraId!;
  const prefix = bell.endsWith('_doorbell_pushed') && bell.startsWith('binary_sensor.')
    ? bell.slice(0, -'doorbell_pushed'.length) : undefined;
  const delivered = (prefix ?? '') + 'package_delivered';
  const retrieved = (prefix ?? '') + 'package_retrieved';
  const sensors = ['is_online', 'person_detected', 'motion_detected', 'animal_detected', 'vehicle_detected'];
  const clients = new Set<ServerResponse>();
  let socket: WebSocket | undefined;
  let states: Record<string, boolean | null> = {};
  let lastDisconnect = Date.now() - 24 * 60 * 60_000;
  let notice: number | undefined;
  let capture: number | undefined;
  function broadcast(event: string, value: unknown) {
    for (const client of clients) client.write('event: ' + event + '\ndata: ' + JSON.stringify(value) + '\n\n');
  }
  function update() {
    const delivery = prefix && store?.current(camera);
    broadcast('door', { sensors: states, delivery: delivery && { ...delivery, notice, capture: capture === delivery.at && Date.now() - delivery.at < 60_000 } });
  }
  function record(at: number, waiting: boolean, live: boolean) {
    if (!store?.event(camera, at, waiting)) return;
    notice = waiting && (live || Date.now() - at < 10_000) ? (live ? Date.now() : at) : undefined;
    capture = undefined;
    update();
    if (!waiting || Date.now() - at > 60_000) return;
    // Never label a photo taken hours after a reconnect as a delivery photo.
    void still().then(({ bytes, type }) => {
      if (store.save(camera, at, bytes, type)) update();
    }).catch(() => {
      if (store.current(camera)?.at === at) { capture = at; update(); }
    });
  }
  async function reconcile() {
    const since = Math.max(lastDisconnect - 30_000, Date.now() - 24 * 60 * 60_000);
    const response = await history('history/period/' + new Date(since).toISOString()
      + '?no_attributes&filter_entity_id=' + delivered + ',' + retrieved);
    const rows = (await response.json() as { entity_id: string; state: string; last_changed: string }[][]).flat()
      .filter(row => row.state === 'on' && [delivered, retrieved].includes(row.entity_id) && Date.parse(row.last_changed) > since)
      .sort((a, b) => eventOrder(Date.parse(b.last_changed), b.entity_id === delivered)
        - eventOrder(Date.parse(a.last_changed), a.entity_id === delivered));
    if (rows.length) record(Date.parse(rows[0].last_changed), rows[0].entity_id === delivered, false);
  }
  function connect() {
    const ws = socket = new WebSocket(connection.base.replace(/^http/, 'ws') + '/api/websocket');
    let id = 1;
    let alive = true;
    let bellState: string | undefined;
    let eventType: string | undefined;
    const ping = setInterval(() => {
      if (!alive || ws.readyState !== 1) return ws.close();
      alive = false;
      ws.send(JSON.stringify({ id: ++id, type: 'ping' }));
    }, 30_000);
    ws.addEventListener('close', () => {
      clearInterval(ping);
      if (socket !== ws) return;
      socket = undefined;
      states = {};
      for (const client of clients) client.end();
      clients.clear();
    });
    ws.addEventListener('error', () => ws.close());
    ws.addEventListener('message', ({ data }) => {
      if (socket !== ws) return;
      try {
        const m = JSON.parse(String(data));
        if (m.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: connection.token }));
        if (m.type === 'auth_ok') ws.send(JSON.stringify({
          id, type: 'subscribe_entities', entity_ids: [bell, ...(prefix ? [delivered, retrieved, ...sensors.map(s => prefix + s)] : [])],
        }));
        if (m.type === 'auth_invalid' || m.success === false) return ws.close();
        if (m.type === 'pong') { alive = true; lastDisconnect = Date.now(); }
        if (!m.event) return;
        // subscribe_entities sends full additions, then only changed fields.
        const { a, c, r } = m.event;
        if (a?.[bell] || r?.includes(bell)) {
          bellState = a?.[bell]?.s;
          eventType = a?.[bell]?.a?.event_type;
        }
        if (a && prefix && store) void reconcile().catch(() => {});
        const change = c?.[bell]?.['+'];
        if (c?.[bell]?.['-']?.a?.includes('event_type')) eventType = undefined;
        if (change?.a?.event_type) eventType = change.a.event_type;
        if (change?.s) {
          const ring = bell.startsWith('binary_sensor.') ? bellState === 'off' && change.s === 'on'
            : eventType === 'ring' && change.s !== bellState && Number.isFinite(Date.parse(change.s));
          bellState = change.s;
          if (ring) broadcast('ring', {});
        }
        if (prefix) {
          for (const key of sensors) {
            const name = prefix + key;
            const state = a?.[name]?.s ?? c?.[name]?.['+']?.s;
            if (state) states[key] = state === 'on' ? true : state === 'off' ? false : null;
            if (r?.includes(name)) delete states[key];
          }
          for (const name of [delivered, retrieved]) {
            const change = c?.[name]?.['+'];
            const value = change ?? a?.[name];
            if (value?.s !== 'on') continue;
            const seconds = value.lc ?? value.lu;
            if (!change && !Number.isFinite(seconds)) continue;
            const at = Number.isFinite(seconds) ? Math.floor(seconds * 1000) : Date.now();
            if (change || Date.now() - at < 60_000) record(at, name === delivered, !!change);
          }
        }
        update();
      } catch { /* Ignore malformed provider events. */ }
    });
  }
  return {
    listen(response: ServerResponse) {
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      response.flushHeaders();
      clients.add(response);
      update();
      if (!socket) connect();
      response.once('close', () => {
        clients.delete(response);
        if (!clients.size && socket) { socket.close(); socket = undefined; states = {}; }
      });
    },
    update,
    canCapture: (at: number) => capture === at && Date.now() - at < 90_000,
  };
}
