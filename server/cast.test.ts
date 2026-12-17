import { EventEmitter, once } from 'node:events';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import type { Worker } from 'node:worker_threads';
import { expect, it, vi } from 'vitest';
import { castPreferences, createCast } from './cast.ts';
import { castFetch } from './cast-fetch.ts';
import { openWallVideoRoute } from './wall-video.ts';

it('requires an unlocked same-origin apply and keeps cast commands scoped to cast playback', async () => {
  const db = new DatabaseSync(':memory:');
  const preferences = castPreferences(db);
  const worker = Object.assign(new EventEmitter(), { terminate: vi.fn(), postMessage: vi.fn() });
  const launch = vi.fn(() => worker as unknown as Worker);
  const server = createServer(openWallVideoRoute((req) => req.headers.cookie === 'admin=test',
    async () => Response.json({ title: 'Test' }), preferences, launch));
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');
    const origin = 'http://127.0.0.1:' + address.port;
    const url = origin + '/api/wall-video';
    const headers = { Origin: origin, Cookie: 'admin=test' };
    const settings = { enabled: true, name: 'Kitchen', revision: 0 };
    const apply = (data = settings, auth = headers) => fetch(url + '?view=cast', {
      method: 'POST', headers: auth, body: JSON.stringify(data),
    });
    const wall = await fetch(url, { headers: { Accept: 'text/event-stream' } });
    const reader = wall.body!.getReader();
    const read = async () => JSON.parse(new TextDecoder().decode((await reader.read()).value).split('data: ')[1]);
    const receiver = await read();
    expect(preferences.read().enabled).toBe(false);
    expect((await apply(settings, { ...headers, Cookie: '' })).status).toBe(401);
    expect((await apply(settings, { ...headers, Origin: 'https://other.test' })).status).toBe(403);
    expect((await apply({ ...settings, name: '<test>' })).status).toBe(400);
    expect(launch).not.toHaveBeenCalled();
    expect((await apply()).status).toBe(200);
    expect((await apply()).status).toBe(409);
    expect(castPreferences(db).read()).toEqual({ ...settings, revision: 1 });
    expect(launch).toHaveBeenCalledExactlyOnceWith('Kitchen');
    worker.emit('message', { ready: true });
    worker.emit('message', { id: 'invalid', position: 0 });
    const id = 'M7lc1UVf-VE';
    worker.emit('message', { id, position: 12 });
    const { playbackId, ...video } = await read();
    expect(video).toEqual({ id, start: 12 });
    worker.emit('message', { command: { action: 'volume', level: 30 } });
    worker.emit('message', { command: { action: 'volume', level: 80 } });
    const player = { status: 'playing', volume: 80, muted: false, position: 13, duration: 60 };
    await fetch(url, { method: 'PUT', headers, body: JSON.stringify({ receiver, playbackId, player, revision: 1 }) });
    expect(await read()).toEqual({ playbackId, command: { action: 'volume', level: 80 } });
    expect(worker.postMessage).toHaveBeenCalledWith(player);
    const command = { action: 'seek', seconds: 42 };
    worker.emit('message', { command });
    expect(await read()).toEqual({ playbackId, command });
    await fetch(url, { method: 'POST', headers, body: JSON.stringify({ url: 'https://youtu.be/sRSZ1Fr3kxI' }) });
    await read();
    expect(worker.postMessage).toHaveBeenLastCalledWith(null);
    worker.emit('message', { command: { action: 'close' } });
    expect((await apply({ ...settings, enabled: false, revision: 1 })).status).toBe(200);
    expect(worker.terminate).toHaveBeenCalledOnce();
    worker.emit('message', { id, position: 12 });
    await fetch(url, { method: 'POST', headers, body: JSON.stringify({ url: 'https://youtu.be/sRSZ1Fr3kxI' }) });
    expect((await read()).id).toBe('sRSZ1Fr3kxI');
    await reader.cancel();
  } finally {
    server.closeAllConnections();
    server.close();
    db.close();
  }
});

it('matches screen secrets to the correct YouTube session and refreshes tokens', async () => {
  const base = 'https://www.youtube.com/api/lounge/';
  const request = vi.fn<typeof fetch>();
  const adapter = castFetch(request);
  for (const id of ['one', 'two']) {
    request.mockResolvedValueOnce(Response.json({ screenId: id, screenIdSecret: id + '-secret' }));
    expect(await (await adapter(base + 'pairing/generate_screen_id')).text()).toBe(id);
    for (const suffix of ['old', 'new']) {
      request.mockResolvedValueOnce(Response.json({ screens: [{ loungeToken: id + suffix }] }));
      await adapter(base + 'pairing/get_lounge_token_batch', { body: new URLSearchParams({ screen_ids: id }) });
    }
  }
  request.mockImplementation(async () => new Response());
  await adapter(base + 'bc/bind?loungeIdToken=onenew');
  expect(new URL(String(request.mock.lastCall![0])).searchParams.get('screenIdSecret')).toBe('one-secret');
  const body = new URLSearchParams({ screen_id: 'two' });
  await adapter(base + 'pairing/register_pairing_code', { body });
  expect(body.get('screenIdSecret')).toBe('two-secret');
  await adapter(base + 'bc/bind?loungeIdToken=oneold');
  expect(String(request.mock.lastCall![0])).not.toContain('secret');
});

it('retries a failed receiver only while the wall is connected', () => {
  vi.useFakeTimers();
  const db = new DatabaseSync(':memory:');
  try {
    const launch = vi.fn(() => { throw new Error('offline'); });
    const cast = createCast(castPreferences(db), vi.fn(), vi.fn(), launch);
    cast.apply({ enabled: true, name: 'Daylight', revision: 0 }, true);
    expect(cast.snapshot().status).toBe('failed');
    vi.advanceTimersByTime(15_000);
    expect(launch).toHaveBeenCalledTimes(2);
    cast.sync(false);
    vi.advanceTimersByTime(300_000);
    expect(launch).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
    db.close();
  }
});
