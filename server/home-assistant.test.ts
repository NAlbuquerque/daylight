import { DatabaseSync } from 'node:sqlite';
import { openDeliveries } from './front-door';
import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ThermostatHistory } from '../src/modules/home/types.ts';
import { openHomeAssistantRoute } from './home-assistant';

const home = 'http://homeassistant.test:8123';
const env = {
  HOMECALENDAR_HOME_ASSISTANT_URL: home,
  HOMECALENDAR_HOME_ASSISTANT_TOKEN: 'example-token',
  HOMECALENDAR_HOME_ASSISTANT_ENTITIES: 'sensor.hall, sensor.humidity, climate.hall, light.kitchen, light.office, lock.front_door',
};
const servers: Server[] = [];

async function start(provider: typeof fetch, environment: Parameters<typeof openHomeAssistantRoute>[0] = env, deliveries?: ReturnType<typeof openDeliveries>) {
  const handler = openHomeAssistantRoute(environment, provider, deliveries);
  const server = createServer((request, response) => void handler(request, response));
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
  const origin = `http://127.0.0.1:${address.port}`;
  const route = origin + '/api/home-assistant';
  return { origin, route, headers: { 'X-Daylight-Home': '1' } };
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
});

describe('Home Assistant route', () => {
  it('proxies only the configured camera and requires a same-origin wall request', async () => {
    const provider = vi.fn<typeof fetch>(async () => new Response('frame', { headers: { 'Content-Type': 'image/jpeg' } }));
    const { route, headers } = await start(provider, {
      ...env, HOMECALENDAR_FRONT_DOOR_CAMERA: 'camera.front_door', HOMECALENDAR_DOORBELL_ENTITY: 'binary_sensor.doorbell',
    });
    const config = await (await fetch(route + '?camera-config', { headers })).json();
    expect(config).toEqual({ enabled: true, doorbell: true });
    const image = route + '?camera-feed=snapshot&entity=camera.unlisted';
    expect((await fetch(image, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status).toBe(403);
    expect(provider).not.toHaveBeenCalled();

    const response = await fetch(image, { headers: { 'Sec-Fetch-Site': 'same-origin' } });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('frame');
    expect(provider.mock.calls[0][0]).toBe(home + '/api/camera_proxy/camera.front_door');
  });

  it('restricts delivery media and signaling to the wall and rejects stale collection commands', async () => {
    const db = new DatabaseSync(':memory:');
    const deliveries = openDeliveries(db);
    const camera = 'camera.entry';
    deliveries.event(camera, 123, true);
    deliveries.save(camera, 123, Buffer.from('photo'), 'image/jpeg');
    const provider = vi.fn<typeof fetch>();
    const { origin, route, headers } = await start(provider, {
      ...env, HOMECALENDAR_FRONT_DOOR_CAMERA: camera, HOMECALENDAR_DOORBELL_ENTITY: 'binary_sensor.entry_doorbell_pushed',
    }, deliveries);
    const local = { ...headers, Origin: origin, 'Sec-Fetch-Site': 'same-origin' };
    const photo = route + '?camera-feed=delivery&at=123';
    expect((await fetch(photo)).status).toBe(403);
    expect((await fetch(route + '?camera-feed=webrtc', { method: 'POST', headers })).status).toBe(403);
    expect((await fetch(route + '?camera-feed=webrtc', { method: 'POST', headers: local, body: 'invalid' })).status).toBe(400);
    const image = await fetch(photo, { headers: local });
    expect(image.headers.get('cache-control')).toBe('no-store');
    expect(await image.text()).toBe('photo');
    const collect = (at: number) => fetch(route + '?camera-feed=collect&at=' + at, { method: 'POST', headers: local });
    expect((await collect(122)).status).toBe(409);
    expect((await collect(123)).status).toBe(204);
    expect((await fetch(photo, { headers: local })).status).toBe(404);
    expect(provider).not.toHaveBeenCalled();
    db.close();
  });

  it('proxies HLS playlists and segments without exposing the upstream stream token', async () => {
    class CameraSocket extends EventTarget {
      constructor() {
        super();
        queueMicrotask(() => this.message({ type: 'auth_required' }));
      }
      message(data: unknown) {
        this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data) }));
      }
      send(data: string) {
        const command = JSON.parse(data);
        if (command.type === 'auth') this.message({ type: 'auth_ok' });
        else if (command.entity_id === 'camera.front_door') this.message({
          id: 1, success: true, result: { url: '/api/hls/abcdef/master_playlist.m3u8' },
        });
        else this.close();
      }
      close() { this.dispatchEvent(new Event('close')); }
    }
    vi.stubGlobal('WebSocket', CameraSocket);
    try {
      const provider = vi.fn<typeof fetch>(async (url) => {
        const asset = new URL(String(url)).pathname;
        if (asset.endsWith('/master_playlist.m3u8')) return new Response('#EXTM3U\r\nplaylist.m3u8\r\n');
        if (asset.endsWith('/playlist.m3u8')) return new Response(
          '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXT-X-SERVER-CONTROL:CAN-BLOCK-RELOAD=YES\n'
          + '#EXT-X-START:TIME-OFFSET=-2\n#EXT-X-PART:URI="./segment/3.0.m4s"\n./segment/3.m4s\n',
        );
        return new Response('video');
      });
      const { route, origin } = await start(provider, { ...env, HOMECALENDAR_FRONT_DOOR_CAMERA: 'camera.front_door' });
      const get = (url: string) => fetch(url, { headers: { 'Sec-Fetch-Site': 'same-origin' } });
      const master = await (await get(route + '?camera-feed=hls')).text();
      expect(master).not.toContain('abcdef');
      const reload = new URL(master.split('\n')[1], origin);
      reload.searchParams.set('_HLS_msn', '3');
      reload.searchParams.set('_HLS_part', '0');
      const playlist = await (await get(reload.href)).text();
      expect(String(provider.mock.calls[1][0])).toBe(home + '/api/hls/abcdef/playlist.m3u8?_HLS_msn=3&_HLS_part=0');
      expect(playlist).toContain('URI="/api/home-assistant?camera-feed=hls&asset=segment%2F3.0.m4s"');
      expect(playlist).toContain('URI="/api/home-assistant?camera-feed=hls&asset=init.mp4"');
      expect(await (await get(origin + '/api/home-assistant?camera-feed=hls&asset=segment%2F3.0.m4s')).text()).toBe('video');
      expect(String(provider.mock.calls[2][0])).toBe(home + '/api/hls/abcdef/segment/3.0.m4s');
      const completeSegment = '/api/home-assistant?camera-feed=hls&asset=segment%2F3.m4s';
      expect(playlist.split('\n')).toContain(completeSegment);
      expect(await (await get(origin + completeSegment)).text()).toBe('video');
      expect((await get(route + '?camera-feed=hls&asset=../secret')).status).toBe(404);
      const fullMaster = await (await get(route + '?camera-feed=hls&segments=full')).text();
      const fullPlaylistUrl = new URL(fullMaster.split('\n')[1], origin);
      expect(fullPlaylistUrl.searchParams.get('segments')).toBe('full');
      const fullPlaylist = await (await get(fullPlaylistUrl.href)).text();
      expect(fullPlaylist).not.toMatch(/EXT-X-(PART|SERVER-CONTROL|START)/);
      expect(fullPlaylist).toContain('asset=segment%2F3.m4s');
      expect(fullPlaylist).toContain('URI="/api/home-assistant?camera-feed=hls&asset=init.mp4"');
      expect(provider).toHaveBeenCalledTimes(6);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reads only configured climate and lighting entities and normalizes their units', async () => {
    const results = new Map<string, unknown>([
      ['/api/states/sensor.hall', { state: '68', attributes: { device_class: 'temperature', unit_of_measurement: '°F', friendly_name: 'Hall' } }],
      ['/api/states/sensor.humidity', { state: '47.5', attributes: { device_class: 'humidity', unit_of_measurement: '%' } }],
      ['/api/states/climate.hall', { state: 'heat', attributes: { current_temperature: 71.6, temperature: 75.2, hvac_action: 'heating' } }],
      ['/api/states/light.kitchen', { state: 'on' }],
      ['/api/template', ['Hallway', 'Hallway', 'Hallway', 'Kitchen', null]],
      ['/api/config', { unit_system: { temperature: '°F' } }],
    ]);
    const provider = vi.fn<typeof fetch>(async (url, options) => {
      expect(new Headers(options?.headers).get('authorization')).toBe('Bearer example-token');
      expect(options?.redirect).toBe('error');
      const value = results.get(new URL(String(url)).pathname);
      return value ? Response.json(value) : new Response(null, { status: 404 });
    });
    const { route, headers } = await start(provider);

    const [response, concurrent] = await Promise.all([fetch(route, { headers }), fetch(route, { headers })]);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const payload = await response.json();
    expect(await concurrent.json()).toEqual(payload);
    expect(payload).toEqual({
      status: 'ready',
      readings: [
        { id: 'sensor.hall', name: 'Hall', room: 'Hallway', kind: 'temperature', value: 20 },
        { id: 'sensor.humidity', name: 'humidity', room: 'Hallway', kind: 'humidity', value: 47.5 },
        { id: 'climate.hall', name: 'hall', room: 'Hallway', kind: 'thermostat', value: expect.closeTo(22), target: expect.closeTo(24), mode: 'heating' },
      ],
      lights: [
        { id: 'light.kitchen', name: 'kitchen', room: 'Kitchen', on: true },
        { id: 'light.office', name: 'office', on: null },
      ],
    });
    expect(provider).toHaveBeenCalledTimes(7);
    expect(provider.mock.calls.map(([url]) => String(url))).not.toContain(home + '/api/states/lock.front_door');
  });

  it('allows same-origin commands for selected lights only and rereads their state', async () => {
    let on = false;
    const actions: unknown[] = [];
    const provider = vi.fn<typeof fetch>(async (url, options) => {
      if (String(url).includes('/api/services/light/')) {
        actions.push([String(url), JSON.parse(String(options?.body))]);
        on = String(url).endsWith('/turn_on');
      }
      return Response.json({ state: on ? 'on' : 'off' });
    });
    const { origin, route, headers } = await start(provider);
    const kitchen = route + '?light=light.kitchen&action=on';
    const post = { method: 'POST', headers: { ...headers, Origin: origin } };

    expect((await fetch(route)).status).toBe(403);
    expect((await fetch(route, { headers: { ...headers, 'X-Forwarded-For': '192.168.1.2' } })).status).toBe(403);
    expect((await fetch(kitchen, { ...post, headers })).status).toBe(403);
    expect((await fetch(kitchen, { ...post, headers: { ...headers, Origin: 'http://other.test' } })).status).toBe(403);
    for (const query of ['light=light.unlisted&action=on', 'light=light.kitchen&light=light.unlisted&action=off', 'light=climate.hall&action=off', 'light=light.kitchen&action=toggle']) {
      expect((await fetch(route + '?' + query, post)).status).toBe(400);
    }
    expect(provider).not.toHaveBeenCalled();

    expect(await (await fetch(route, { headers })).json()).toMatchObject({ lights: [{ on: false }, { on: false }] });
    const changed = await fetch(kitchen, post);
    expect(changed.status).toBe(200);
    expect(await changed.json()).toMatchObject({ status: 'ready', lights: [{ id: 'light.kitchen', on: true }, { id: 'light.office', on: true }] });

    const group = route + '?light=light.kitchen&light=light.office&action=off';
    expect(await (await fetch(group, post)).json()).toMatchObject({ lights: [{ id: 'light.kitchen', on: false }, { id: 'light.office', on: false }] });
    expect(await (await fetch(route, { headers })).json()).toMatchObject({ lights: [{ on: false }, { on: false }] });
    expect(provider.mock.calls.filter(([url]) => String(url) === home + '/api/config')).toHaveLength(1);
    expect(actions).toEqual([
      [home + '/api/services/light/turn_on', { entity_id: 'light.kitchen' }],
      [home + '/api/services/light/turn_off', { entity_id: ['light.kitchen', 'light.office'] }],
    ]);
  });

  it('serves only the configured thermostat history on the wall and retains gaps in attribute readings', async () => {
    const provider = vi.fn<typeof fetch>(async (input, options) => {
      expect(new Headers(options?.headers).get('authorization')).toBe('Bearer example-token');
      const url = new URL(String(input));
      if (url.pathname === '/api/config') return Response.json({ unit_system: { temperature: '°F' } });
      expect(url.searchParams.get('filter_entity_id')).toBe('climate.hall');
      expect(url.searchParams.get('significant_changes_only')).toBe('0');
      expect(url.searchParams.has('minimal_response')).toBe(false);
      const start = Date.parse(url.pathname.split('/').at(-1)!);
      const end = Date.parse(url.searchParams.get('end_time')!);
      expect(end - start).toBe(8 * 60 * 60_000);
      const hours = (offset: number) => new Date(start + offset * 60 * 60_000).toISOString();
      return Response.json([[
        { entity_id: 'climate.hall', state: 'heat', last_changed: hours(-6), last_updated: hours(-1), attributes: { current_temperature: 68, hvac_action: 'heating' } },
        { entity_id: 'climate.hall', state: 'heat', last_changed: hours(-6), last_updated: hours(1), attributes: { current_temperature: 71.6, hvac_action: 'heating' } },
        { entity_id: 'climate.hall', state: 'unavailable', last_updated: hours(2), attributes: { current_temperature: 80, hvac_action: 'heating' } },
        { entity_id: 'climate.unlisted', state: 'heat', last_updated: hours(3), attributes: { current_temperature: 75 } },
        { entity_id: 'climate.hall', state: 'cool', last_updated: hours(6), attributes: { current_temperature: 69.8, hvac_action: 'cooling' } },
        { entity_id: 'climate.hall', state: 'cool', last_updated: hours(6.25), attributes: { current_temperature: 69.8, hvac_action: 'idle' } },
        { entity_id: 'climate.hall', state: 'cool', last_updated: hours(7), attributes: { current_temperature: 69.8 } },
      ]]);
    });
    const { route, headers } = await start(provider);
    const history = route + '?thermostat-history=climate.hall';
    expect((await fetch(history)).status).toBe(403);
    expect((await fetch(history, { headers: { ...headers, 'Sec-Fetch-Site': 'cross-site' } })).status).toBe(403);
    expect((await fetch(route + '?thermostat-history=climate.unlisted', { headers })).status).toBe(404);
    expect((await fetch(route + '?thermostat-history=sensor.hall', { headers })).status).toBe(404);
    expect(provider).not.toHaveBeenCalled();
    const response = await fetch(history, { headers });
    expect(response.headers.get('cache-control')).toBe('no-store');
    const { end, temperatures, activity } = await response.json() as ThermostatHistory;
    expect(activity).toEqual([
      { start: end - 8 * 60 * 60_000, end: end - 6 * 60 * 60_000, action: 'heating' },
      { start: end - 2 * 60 * 60_000, end: end - 1.75 * 60 * 60_000, action: 'cooling' },
    ]);
    expect(temperatures).toHaveLength(97);
    expect(temperatures[0]).toBe(20);
    expect(temperatures[12]).toBeCloseTo(22);
    expect(temperatures.slice(24, 72).every((value: unknown) => value === null)).toBe(true);
    expect(temperatures.at(-1)).toBeCloseTo(21);
    expect((await fetch(history, { headers })).status).toBe(200);
    expect(provider).toHaveBeenCalledTimes(2);
  });

  it('distinguishes missing configuration from an unreachable provider', async () => {
    const provider = vi.fn<typeof fetch>(async () => { throw new Error('Network failure'); });
    const empty = await start(provider, {});
    expect(await (await fetch(empty.route, { headers: empty.headers })).json()).toEqual({ status: 'unconfigured' });
    expect(provider).not.toHaveBeenCalled();

    const configured = await start(provider);
    expect(await (await fetch(configured.route, { headers: configured.headers })).json()).toEqual({ status: 'offline' });
  });
});
