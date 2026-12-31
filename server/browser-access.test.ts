import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { PhotoLibrary } from '../src/domain/photos.ts';
import { blockPrivateRequest } from './browser-access.ts';
import { openLayout } from './layout.ts';

const privateRoutes = [
  'layout', 'preferences', 'orientation', 'music-settings', 'whiteboard', 'activity', 'ui-config',
  'calendar-settings', 'calendar-reminders', 'calendar-travel', 'family', 'calendars', 'weather',
  'briefing', 'guest-wifi', 'home-assistant', 'sonos', 'wall-video', 'wall-audio', 'kiosk',
  'screen-saver', 'screen-saver/photo-sizes', 'photos/party', 'photos/albums/1/sharing',
  'games', 'games-library', 'games-artwork', 'remote-play', 'system', 'releases', 'update',
  'restart', 'reboot', 'shutdown', 'future-private-feature',
];

it('denies private actions before dispatch for LAN and proxied visitors', () => {
  for (const peer of [
    { address: '192.0.2.2', headers: { host: 'display.example.test' } },
    { address: '127.0.0.1', headers: { host: 'localhost', forwarded: 'for=192.0.2.2' } },
  ]) {
    for (const route of privateRoutes) {
      for (const method of ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'PATCH']) {
        const request = { method, url: '/api/' + route, socket: { remoteAddress: peer.address },
          headers: peer.headers } as IncomingMessage;
        let status = 0;
        let cache = '';
        const response = {
          writeHead(code: number, headers: Record<string, string>) {
            status = code;
            cache = headers['Cache-Control'];
          },
          end() {},
        } as unknown as ServerResponse;
        expect(blockPrivateRequest(request, response, () => false), method + ' ' + route).toBe(true);
        expect([status, cache]).toEqual([401, 'no-store']);
      }
    }
  }
});

it('keeps kiosk, admin, active participant and shared reader permissions separate through the gate', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-policy-'));
  const layout = openLayout(directory, '123456', {});
  const server = createServer((request, response) => {
    if (!blockPrivateRequest(request, response, layout.unlocked)) void layout.handle(request, response);
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a local fixture');
    const origin = 'http://127.0.0.1:' + address.port;
    const phone = { 'X-Forwarded-For': '192.0.2.5' };
    const api = (path: string, method = 'GET', headers: Record<string, string> = phone, body?: string | Uint8Array<ArrayBuffer>) =>
      fetch(origin + '/api/' + path, { method, headers: { Origin: origin, ...headers }, body });
    const access = (action: string, headers: Record<string, string> = {}) =>
      api('access', 'PUT', { ...phone, ...headers, 'Content-Type': 'application/json' },
        JSON.stringify(action === 'unlock' ? { action, pin: '123456' } : { action }));
    const library = async () => (await api('photos', 'GET', {})).json() as Promise<PhotoLibrary>;
    expect((await api('layout', 'GET', {})).status).toBe(200);
    expect((await api('layout')).status).toBe(401);
    expect((await api('photos', 'POST')).status).toBe(401);
    expect((await api('photos/destination', 'POST')).status).toBe(401);
    expect((await api('photos/shared', 'POST')).status).toBe(403);
    const login = await access('unlock');
    expect(login.status).toBe(200);
    const host = { ...phone, Cookie: login.headers.get('set-cookie')!.split(';')[0] };
    expect((await api('layout', 'GET', host)).status).toBe(200);
    expect((await api('photos/party', 'PUT', host)).status).toBe(403);
    expect((await api('photos/party', 'PUT', {})).status).toBe(204);
    const key = (await library()).party!.key;
    const guest = { ...phone, 'X-Upload-Key': key };
    const vote = () => api('photos/vote', 'POST', { ...guest,
      'X-Voter': 'a'.repeat(32), 'X-Award': 'Best props', 'X-Entry': '1' });
    const shared = (token: string, suffix = '') =>
      api('photos/shared' + suffix, 'POST', { ...phone, 'X-Album-Key': token });
    const jpeg = new Uint8Array([255, 216, 255, 192, 0, 8, 8, 0, 7, 0, 5, 0, 255, 217]);
    const upload = () => api('photos', 'POST', { ...guest, 'Content-Type': 'image/jpeg', 'X-Message': 'fixture' }, jpeg);
    expect((await api('photos/destination', 'POST', guest)).status).toBe(200);
    expect((await upload()).status).toBe(201);
    expect((await vote()).status).toBe(204);
    const snapshot = await library();
    const photo = snapshot.party!.photos[0];
    expect(photo.votes).toEqual({ 'Best props': 1 });
    const ballot = () => api('photos/ballot', 'POST', guest);
    expect((await api('photos/ballot', 'POST', phone)).status).toBe(401);
    expect(await (await ballot()).json()).toEqual([{ number: 1 }]);
    const album = 'photos/albums/' + snapshot.albums![0].id;
    for (const path of ['layout', 'photos', 'photos/' + photo.id, album + '.zip', 'guest-wifi', 'screen-saver']) {
      expect((await api(path, 'GET', guest)).status, path).toBe(401);
    }
    expect((await api('guest-wifi', 'POST', { ...guest, 'X-Party-Wall': '1' })).status).toBe(401);
    expect((await shared(key)).status).toBe(403);
    expect((await api(album + '/sharing', 'PUT', guest)).status).toBe(401);
    expect((await api(album + '/sharing', 'PUT', host)).status).toBe(204);
    const owner = await (await api('photos', 'GET', host)).json() as PhotoLibrary;
    const link = owner.albums![0].shareKey!;
    expect((await shared(link, '/' + photo.id)).status).toBe(200);
    expect(await (await api('photos/destination', 'POST', guest)).json()).toEqual({ theme: 'nye-2027', sharing: true });
    const options = await ballot();
    expect(await options.json()).toEqual([{ number: 1, id: photo.id }]);
    const poll = () => api('photos/ballot', 'POST', { ...guest, 'X-Ballot-Revision': options.headers.get('x-ballot-revision')! });
    expect((await poll()).status).toBe(204);
    const live = await shared(key);
    expect(live.headers.get('cache-control')).toBe('no-store');
    const data = await live.json() as { photos: unknown };
    expect(data.photos).toEqual([{ id: photo.id, number: 1, awards: ['Best props'] }]);
    expect((await api('photos/destination', 'POST', { ...phone, 'X-Upload-Key': link })).status).toBe(401);
    expect((await api(album + '/sharing', 'DELETE', host)).status).toBe(204);
    expect(await (await poll()).json()).toEqual([{ number: 1 }]);
    expect((await shared(link, '/' + photo.id)).status).toBe(403);
    expect((await shared(key)).status).toBe(403);
    expect((await vote()).status).toBe(204);
    expect((await api('photos/party', 'DELETE', {})).status).toBe(204);
    expect((await ballot()).status).toBe(401);
    expect((await vote()).status).toBe(401);
    expect((await upload()).status).toBe(401);
    expect((await access('lock', host)).status).toBe(200);
    expect((await api('layout', 'GET', host)).status).toBe(401);
    expect((await api('guest-wifi', 'GET', host)).status).toBe(401);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    layout.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
