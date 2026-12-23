import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { expect, it } from 'vitest';
import { openRemotePlay } from './remotePlay.ts';

it('protects settings, checks revisions and hands each command to the desktop once', async () => {
  const db = new DatabaseSync(':memory:');
  const open = () => openRemotePlay(db, req => req.headers.cookie === 'admin');
  let app = open();
  const server = createServer((req, res) => void app.handle(req, res)).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw Error();
    const origin = 'http://127.0.0.1:' + address.port;
    const post = (value: object, from = origin) => fetch(origin, {
      method: 'POST', headers: { origin: from, cookie: 'admin' }, body: JSON.stringify(value),
    });
    const settings = { action: 'apply', nickname: 'PS5 Den', host: '192.168.1.44', revision: 0 };
    expect((await fetch(origin)).status).toBe(401);
    expect((await post(settings, 'https://example.org')).status).toBe(403);
    expect((await post({ ...settings, nickname: '--help' })).status).toBe(400);
    expect((await post({ ...settings, host: '127.0.0.1' })).status).toBe(400);
    expect((await post(settings)).status).toBe(200);
    app = open();
    expect((await post(settings)).status).toBe(409);
    const play = { action: 'play', revision: 1 };
    expect((await post(play)).status).toBe(409);
    app.heartbeat('ready');
    expect((await post(play)).status).toBe(202);
    expect((await post(play)).status).toBe(409);
    expect(app.heartbeat('ready')).toBe('ps5|play|PS5 Den|192.168.1.44\n');
    expect(app.heartbeat('running')).toBe('');
    expect((await post({ action: 'stop', revision: 1 })).status).toBe(202);
    expect(app.heartbeat('running')).toBe('ps5|stop\n');
  } finally { server.close(); db.close(); }
});
