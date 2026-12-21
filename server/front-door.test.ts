import { DatabaseSync } from 'node:sqlite';
import { EventEmitter } from 'node:events';
import type { ServerResponse } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import { cameraStills, doorMonitor, openDeliveries } from './front-door';

const connection = { base: 'http://home.test', token: 'test', cameraId: 'camera.door' };

afterEach(() => vi.unstubAllGlobals());

it('persists only the latest package, discards late media and ignores replay after manual collection', () => {
  const db = new DatabaseSync(':memory:');
  const store = openDeliveries(db);
  const camera = connection.cameraId;
  expect(store.event(camera, 100, true)).toBe(true);
  expect(store.save(camera, 100, Buffer.from('frame'), 'image/jpeg')).toBe(true);
  expect(openDeliveries(db).current(camera)).toEqual({ at: 100, image: true });
  expect(store.current('camera.other')).toBeNull();
  expect(store.event(camera, 110, true)).toBe(true);
  expect(store.photo(camera, 100)).toBeUndefined();
  expect(store.collect(camera, 100)).toBe(false);
  expect(store.event(camera, 105, false)).toBe(false);
  expect(store.collect(camera, 110)).toBe(true);
  expect(store.event(camera, 110, true)).toBe(false);
  expect(store.save(camera, 110, Buffer.from('late'), 'image/jpeg')).toBe(false);
  expect(store.current(camera)).toBeNull();
  db.close();
});

it('shares simultaneous snapshot reads and retries after errors without caching a stale frame', async () => {
  const provider = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(new Response('image', { headers: { 'Content-Type': 'image/jpeg' } }));
  const get = cameraStills(connection, provider);
  const first = get();
  expect(get()).toBe(first);
  await expect(first).rejects.toThrow();
  expect((await get()).bytes.toString()).toBe('image');
  expect(provider).toHaveBeenCalledTimes(2);
});

it('shares one HA subscription, holds delivery across the falling edge and clears the photo on retrieval', async () => {
  const db = new DatabaseSync(':memory:');
  const store = openDeliveries(db);
  const prefix = 'binary_sensor.door_';
  const bell = prefix + 'doorbell_pushed';
  const sockets: Socket[] = [];
  class Socket extends EventTarget {
    constructor() { super(); sockets.push(this); }
    send = vi.fn();
    close() { this.dispatchEvent(new Event('close')); }
    emit(event: unknown) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ event }) })); }
  }
  vi.stubGlobal('WebSocket', Socket);
  const still = vi.fn(async () => ({ bytes: Buffer.from('photo'), type: 'image/jpeg' }));
  const history = vi.fn(async () => Response.json([]));
  const monitor = doorMonitor(connection, bell, store, history, still);
  const clients = [0, 1].map(() => Object.assign(new EventEmitter(), {
    writeHead: vi.fn(), flushHeaders: vi.fn(), write: vi.fn(), end: vi.fn(),
  }));
  for (const client of clients) monitor.listen(client as unknown as ServerResponse);
  try {
    expect(sockets).toHaveLength(1);
    const socket = sockets[0];
    socket.emit({ a: { [bell]: { s: 'off' }, [prefix + 'is_online']: { s: 'on' } } });
    const at = Date.now();
    const change = (name: string, state: string, time: number) => socket.emit({
      c: { [prefix + name]: { '+': { s: state, lc: time / 1000 } } },
    });
    change('doorbell_pushed', 'on', at);
    expect(clients[0].write).toHaveBeenCalledWith(expect.stringContaining('event: ring'));
    change('package_delivered', 'on', at);
    change('package_delivered', 'off', at + 10);
    await Promise.resolve();
    expect(store.current(connection.cameraId)).toEqual({ at, image: true });
    expect(still).toHaveBeenCalledTimes(1);
    expect(history).toHaveBeenCalledTimes(1);
    expect(clients[1].write).toHaveBeenCalledWith(expect.stringContaining('"is_online":true'));
    change('package_retrieved', 'on', at + 100);
    expect(store.current(connection.cameraId)).toBeNull();
    expect(store.photo(connection.cameraId, at)).toBeUndefined();
  } finally {
    clients.forEach(client => client.emit('close'));
    db.close();
  }
});
