import type { WifiCode } from '../src/domain/guestWifi.ts';
import type { PhotoLibrary } from '../src/domain/photos.ts';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { defaultScreenSaver, screenSaverEndpoint, screenSaverPhotoSizesEndpoint, screenSaverPhotoUrl, type ScreenSaverSettings } from '../src/domain/screenSaver.ts';
import { openLayout } from './layout.ts';
import { defaultConfiguration, type LayoutSnapshot, type RegionalPreferences } from '../src/domain/dashboard.ts';

async function startTestServer(directory: string, env: Record<string, string> = {}) {
  const layout = openLayout(directory, '123456', env);
  const server = createServer(layout.handle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a TCP port.');
  const origin = `http://127.0.0.1:${address.port}`;
  return {
    origin,
    access: (data: object, cookie?: string) => fetch(`${origin}/api/access`, {
      method: 'PUT', headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
      body: JSON.stringify(data),
    }),
    readScreenSaver: (path = screenSaverEndpoint, headers?: Record<string, string>) => fetch(origin + path, { headers }),
    uploadScreenSaver: (photos: File[], cookie?: string) => {
      const body = new FormData();
      for (const photo of photos) body.append('photo', photo);
      return fetch(origin + screenSaverEndpoint, {
        method: 'POST', headers: { Origin: origin, 'X-Forwarded-For': '192.168.1.10', ...(cookie && { Cookie: cookie }) }, body,
      });
    },
    writeScreenSaver: (revision: number, settings: object, photos: (string | File)[], cookie?: string) => {
      const body = new FormData();
      body.set('revision', String(revision));
      body.set('settings', JSON.stringify(settings));
      for (const photo of photos) body.append('photo', photo);
      return fetch(origin + screenSaverEndpoint, {
        method: 'PUT', headers: { Origin: origin, ...(cookie && { Cookie: cookie }) }, body,
      });
    },
    readActivity: (headers?: Record<string, string>) => fetch(`${origin}/api/activity`, { headers }),
    readPreferences: (headers?: Record<string, string>) => fetch(`${origin}/api/preferences`, { headers }),
    writePreferences: (data: object, cookie?: string, headers?: Record<string, string>) => fetch(`${origin}/api/preferences`, {
      method: 'PUT',
      headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }), ...headers },
      body: JSON.stringify(data),
    }),
    writeActivity: (data: object) => fetch(`${origin}/api/activity`, {
      method: 'PUT',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
    read: (etag?: string) => fetch(`${origin}/api/layout`, { headers: etag ? { 'If-None-Match': etag } : undefined }),
    write: (data: object, requestOrigin = origin, cookie?: string) => fetch(`${origin}/api/layout`, {
      method: 'PUT',
      headers: { Origin: requestOrigin, 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
      body: JSON.stringify(data),
    }),
    async close() {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      layout.close();
    },
  };
}

it('shares applied changes, rejects stale writes, and restores the layout after restart', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'homecalendar-test-'));
  let client = await startTestServer(directory);
  try {
    const legacy = {
      schemaVersion: 1,
      modules: defaultConfiguration.modules,
      regionalPreferences: defaultConfiguration.regionalPreferences,
    };
    const seed = new DatabaseSync(join(directory, 'layout.sqlite'));
    try {
      seed.prepare('UPDATE layout SET configuration = ? WHERE id = 1').run(JSON.stringify(legacy));
    } finally {
      seed.close();
    }
    const initial = await client.read();
    expect(await initial.json()).toMatchObject({ revision: 0, requiresPin: true, configuration: defaultConfiguration });
    const etag = initial.headers.get('ETag')!;
    expect(etag).toBeTruthy();
    const unchanged = await client.read(etag);
    expect(unchanged.status).toBe(304);
    expect(await unchanged.text()).toBe('');
    const configuration = {
      ...defaultConfiguration,
      modules: defaultConfiguration.modules.map((module) => {
        if (module.id === 'weather') return { ...module, enabled: false };
        if (module.id === 'home') return { ...module, size: 'tall' };
        return module;
      }),
      moduleSettings: {
        agenda: { calendars: ['sports'], eventLimit: 1, showLocations: false },
        letterBoard: { message: 'GOOD\nMORNING!' },
      },
    };
    const draft = { revision: 0, configuration, pin: '123456' };
    expect((await client.write(draft, 'https://example.test')).status).toBe(403);
    expect((await client.write({ ...draft, pin: '111111' })).status).toBe(401);
    expect((await client.write({ ...draft, configuration: legacy })).status).toBe(400);
    const applied = await client.write(draft);
    expect(applied.status).toBe(200);
    const saved = { revision: 1, configuration, requiresPin: true };
    expect(await applied.json()).toEqual(saved);
    const updated = await client.read(etag);
    expect(updated.status).toBe(200);
    expect(updated.headers.get('ETag')).not.toBe(etag);
    expect(await updated.json()).toEqual(saved);
    const stale = await client.write(draft);
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ latest: saved });
    await client.close();
    client = await startTestServer(directory);
    expect(await (await client.read()).json()).toEqual(saved);
    const activity = await (await client.readActivity()).json() as {
      logs: { source: string; message: string }[];
      events: { id: number; source: string }[];
    };
    expect(activity.logs.map(({ source }) => source)).toEqual(['letter-board', 'agenda', 'home', 'weather']);
    expect(JSON.stringify(activity)).not.toContain('MORNING');
    expect(activity.events).toMatchObject([{ source: 'letter-board' }]);
    expect((await client.writeActivity({ action: 'dismiss', id: activity.events[0].id })).status).toBe(401);
    const dismissed = await client.writeActivity({ action: 'dismiss', id: activity.events[0].id, pin: '123456' });
    expect(await dismissed.json()).toMatchObject({ events: [{ dismissedAt: expect.any(Number) }] });
    const cleared = await client.writeActivity({ action: 'clear', pin: '123456' });
    expect(await cleared.json()).toMatchObject({ events: [], logs: activity.logs });
  } finally {
    await client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('stores photos from the phone console immediately and keeps the currently applied screen saver choices', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-phone-photos-'));
  const client = await startTestServer(directory);
  try {
    const access = await client.access({ action: 'unlock', pin: '123456' });
    const cookie = access.headers.get('set-cookie')!.split(';')[0];
    const settings = { enabled: true, style: 'letter-board', delayMinutes: 10, showClock: true };
    expect((await client.writeScreenSaver(0, settings, [], cookie)).status).toBe(200);
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 8, 8, 0, 7, 0, 5, 0, 0xff, 0xd9]);
    const photo = new File([jpeg], 'phone.jpg', { type: 'image/jpeg' });
    expect((await client.uploadScreenSaver([photo])).status).toBe(401);
    expect((await client.uploadScreenSaver(Array<File>(101).fill(photo), cookie)).status).toBe(400);
    const uploads = await Promise.all([
      client.uploadScreenSaver(Array<File>(99).fill(photo), cookie),
      client.uploadScreenSaver([photo], cookie),
    ]);
    expect(uploads.map(({ status }) => status)).toEqual([201, 201]);
    const wall = await (await client.read()).json() as LayoutSnapshot;
    expect(wall).toMatchObject({ revision: 3, configuration: { screenSaver: settings } });
    expect(wall.configuration.screenSaver?.photoIds).toHaveLength(100);
    expect((await client.uploadScreenSaver([photo], cookie)).status).toBe(409);
    expect(await (await client.readScreenSaver(screenSaverPhotoSizesEndpoint)).json())
      .toEqual({ aspectRatios: Object.fromEntries(wall.configuration.screenSaver!.photoIds.map((id) => [id, 5 / 7])) });
    for (const id of wall.configuration.screenSaver!.photoIds) {
      const persisted = await client.readScreenSaver(screenSaverPhotoUrl(id));
      expect(new Uint8Array(await persisted.arrayBuffer())).toEqual(jpeg);
    }
    expect((await client.writeScreenSaver(1, settings, [], cookie)).status).toBe(409);
  } finally {
    await client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('keeps an admin browser unlocked through multiple actions and a restart, then revokes it when locked', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-access-'));
  let client = await startTestServer(directory);
  try {
    expect((await client.write({ revision: 0, configuration: defaultConfiguration })).status).toBe(401);
    const unlocked = await client.access({ action: 'unlock', pin: '123456' });
    expect(unlocked.status).toBe(200);
    const cookie = unlocked.headers.get('set-cookie')!;
    expect(cookie).toContain('HttpOnly; SameSite=Strict');
    const token = cookie.split(';')[0];
    expect((await client.write({ revision: 0, configuration: defaultConfiguration }, undefined, token)).status).toBe(200);
    expect((await client.write({ revision: 1, configuration: defaultConfiguration }, undefined, token)).status).toBe(200);
    await client.close();
    client = await startTestServer(directory);
    expect((await client.write({ revision: 2, configuration: defaultConfiguration }, undefined, token)).status).toBe(200);
    expect((await client.access({ action: 'lock' }, token)).status).toBe(200);
    expect((await client.write({ revision: 3, configuration: defaultConfiguration }, undefined, token)).status).toBe(401);
  } finally {
    await client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('saves only regional preferences with the shared revision and protects LAN diagnostics', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-preferences-'));
  const client = await startTestServer(directory);
  try {
    const network = { 'X-Forwarded-For': '192.168.1.10' };
    for (const path of ['/api/layout', '/api/layout?view=manage', '/api/access?view=manage']) {
      expect((await fetch(client.origin + path, { headers: network })).status).toBe(401);
    }
    expect((await client.readActivity(network)).status).toBe(401);
    expect((await client.readPreferences(network)).status).toBe(401);
    const unlocked = await client.access({ action: 'unlock', pin: '123456' });
    const cookie = unlocked.headers.get('Set-Cookie')?.split(';')[0];
    expect(cookie).toBeTruthy();
    expect((await client.readActivity({ ...network, Cookie: cookie! })).status).toBe(200);
    const initial = await (await client.readPreferences({ ...network, Cookie: cookie! })).json() as { preferences: RegionalPreferences; revision: number };
    expect(initial).toEqual({ revision: 0, preferences: defaultConfiguration.regionalPreferences });
    const preferences = { ...initial.preferences, temperatureUnit: 'C', timeZone: 'Europe/Lisbon', timeFormat: '24h' };
    const draft = { revision: 0, preferences, configuration: { ...defaultConfiguration, modules: [] } };
    expect((await client.writePreferences(draft)).status).toBe(401);
    expect((await client.writePreferences({ ...draft, preferences: { ...preferences, timeZone: 'Invalid/Zone' } }, cookie)).status).toBe(400);
    const saved = await client.writePreferences(draft, cookie);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ revision: 1, preferences });
    const layout = await (await client.read()).json() as LayoutSnapshot;
    expect(layout.configuration).toEqual({ ...defaultConfiguration, regionalPreferences: preferences });
    const stale = await client.writePreferences(draft, cookie);
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ latest: { revision: 1, preferences } });
    const wallpaper = { photoId: '31ca4728-87ad-42be-865a-7970566f3720', dimming: 25, opacity: 80 };
    const wallAppearance = { theme: 'dark', accent: 'sage', textSize: 'xx-large', appTransition: 'fade', appClock: 'bottom', wallpaper };
    expect((await client.writePreferences({ revision: 1, wallAppearance })).status).toBe(401);
    expect((await client.writePreferences({ revision: 1, wallAppearance: { theme: 'neon' } }, cookie)).status).toBe(400);
    expect((await client.writePreferences({ revision: 1, wallAppearance: { theme: 'system' } }, cookie)).status).toBe(400);
    expect((await client.writePreferences({ revision: 1, wallAppearance }, cookie, network)).status).toBe(403);
    expect((await client.write({ revision: 1, configuration: { ...layout.configuration, wallAppearance } }, undefined, cookie)).status).toBe(403);
    expect((await client.writePreferences({ revision: 1, wallAppearance: { appClock: 'left' } }, cookie)).status).toBe(400);
    expect((await client.write({ revision: 1, configuration: { ...layout.configuration, wallAppearance: { appClock: 'top' } } }, undefined, cookie)).status).toBe(403);
    expect((await client.writePreferences({ revision: 1, wallAppearance: { appTransition: 'swipe' } }, cookie)).status).toBe(400);
    expect((await client.write({ revision: 1, configuration: { ...layout.configuration, wallAppearance: { appTransition: 'instant' } } }, undefined, cookie)).status).toBe(403);
    expect((await client.writePreferences({ revision: 1, wallAppearance: { accent: 'neon' } }, cookie)).status).toBe(400);
    expect((await client.write({ revision: 1, configuration: { ...layout.configuration, wallAppearance: { accent: 'rose' } } }, undefined, cookie)).status).toBe(403);
    for (const invalid of [{ photoId: '../layout' }, { dimming: -1 }, { dimming: 101 }, { opacity: 64 }, { opacity: 100.5 }]) {
      expect((await client.writePreferences({ revision: 1, wallAppearance: { wallpaper: { ...wallpaper, ...invalid } } }, cookie)).status).toBe(400);
    }
    expect((await client.write({ revision: 1, configuration: { ...layout.configuration, wallAppearance: { wallpaper } } }, undefined, cookie)).status).toBe(403);
    const appearance = await client.writePreferences({ revision: 1, wallAppearance }, cookie);
    expect(await appearance.json()).toEqual({ revision: 2, preferences, wallAppearance });
    expect((await client.read().then((response) => response.json()))).toMatchObject({
      configuration: { ...defaultConfiguration, regionalPreferences: preferences, wallAppearance },
    });
    const staleSize = await client.writePreferences({ revision: 1, wallAppearance: { textSize: 'large' } }, cookie);
    expect(staleSize.status).toBe(409);
    expect((await client.writePreferences({ revision: 2, wallAppearance: { theme: 'dark', textSize: 'large' } }, cookie, network)).status).toBe(403);
    const browserSize = await client.writePreferences({ revision: 2, wallAppearance: { theme: 'dark' } }, cookie);
    expect(await browserSize.json()).toEqual({ revision: 3, preferences, wallAppearance: { theme: 'dark' } });
  } finally {
    await client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('saves screen saver settings and private photos together and rejects stale changes', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-screen-saver-'));
  let client = await startTestServer(directory);
  try {
    expect(await (await client.readScreenSaver()).json()).toEqual({
      revision: 0, settings: defaultScreenSaver, board: defaultConfiguration.moduleSettings.letterBoard,
      preferences: defaultConfiguration.regionalPreferences,
    });
    const access = await client.access({ action: 'unlock', pin: '123456' });
    const cookie = access.headers.get('set-cookie')!.split(';')[0];
    const protection = { pixelShift: false, rotate: true, intervalMinutes: 15, photoBreaks: true };
    const settings = { enabled: true, style: 'photos', delayMinutes: 5, showClock: true, shufflePhotos: true, protection, showNotifications: true, notificationSeconds: 15 };
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9, 0xff, 0xd9]);
    const upload = new File([jpeg], 'test.jpg', { type: 'image/jpeg' });
    expect((await client.writeScreenSaver(0, settings, [upload])).status).toBe(401);
    expect((await client.writeScreenSaver(0, settings, [], cookie)).status).toBe(400);
    expect((await client.writeScreenSaver(0, { ...settings, notificationSeconds: -1 }, [upload], cookie)).status).toBe(400);
    expect((await client.writeScreenSaver(0, { ...settings, showNotifications: 1 }, [upload], cookie)).status).toBe(400);
    expect((await client.writeScreenSaver(0, { ...settings, delayMinutes: 3 }, [upload], cookie)).status).toBe(400);
    expect((await client.writeScreenSaver(0, { ...settings, showClock: 'yes' }, [upload], cookie)).status).toBe(400);
    expect((await client.writeScreenSaver(0, { ...settings, shufflePhotos: 'yes' }, [upload], cookie)).status).toBe(400);
    const response = await client.writeScreenSaver(0, settings, [upload], cookie);
    expect(response.status).toBe(200);
    const applied = await response.json() as { revision: number; settings: ScreenSaverSettings };
    expect(applied).toMatchObject({ revision: 1, settings: { ...settings, photoIds: [expect.stringMatching(/^[a-f0-9]{32}$/)] } });
    const [photoId] = applied.settings.photoIds;
    const path = screenSaverPhotoUrl(photoId);
    const network = { 'X-Forwarded-For': '192.168.1.10' };
    expect((await client.readScreenSaver(path, network)).status).toBe(401);
    const photo = await client.readScreenSaver(path, { ...network, Cookie: cookie });
    expect(photo.headers.get('Content-Type')).toBe('image/jpeg');
    expect(new Uint8Array(await photo.arrayBuffer())).toEqual(jpeg);

    const stale = await client.writeScreenSaver(0, defaultScreenSaver, [], cookie);
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ latest: applied });
    const layout = await (await client.write({ revision: 1, configuration: defaultConfiguration }, undefined, cookie)).json() as LayoutSnapshot;
    expect(layout.configuration.screenSaver).toEqual(applied.settings);

    await client.close();
    client = await startTestServer(directory);
    expect(await (await client.readScreenSaver()).json()).toEqual({ ...applied, revision: 2 });
    expect((await client.readScreenSaver(path)).status).toBe(200);
    const hiddenClock = await client.writeScreenSaver(2, { ...settings, showClock: false, shufflePhotos: undefined, protection: undefined }, [photoId], cookie);
    expect(await hiddenClock.json()).toMatchObject({ revision: 3, settings: { showClock: false, shufflePhotos: true, protection, photoIds: [photoId] } });
    expect(await (await client.readPreferences()).json()).toMatchObject({ notificationSeconds: 15 });
    expect((await client.writePreferences({ revision: 3, notificationSeconds: -1 }, cookie)).status).toBe(400);
    const duration = await client.writePreferences({ revision: 3, notificationSeconds: 8 }, cookie, network);
    expect(await duration.json()).toMatchObject({ revision: 4, notificationSeconds: 8 });
    expect(await (await client.readScreenSaver()).json()).toMatchObject({
      settings: { ...settings, notificationSeconds: 8, showClock: false, photoIds: [photoId] },
    });
    const trivia = { ...defaultScreenSaver, style: 'trivia', triviaTopics: ['world-events'] };
    const changed = await client.writeScreenSaver(4, trivia, [], cookie);
    expect(await changed.json()).toMatchObject({ settings: { ...trivia, notificationSeconds: 8 } });
    expect((await client.readScreenSaver(path)).status).toBe(404);
  } finally {
    await client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('shares board presets with the saver and restores current mode when the selected preset is deleted', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-board-'));
  const client = await startTestServer(directory);
  try {
    const pin = '123456';
    const access = await client.access({ action: 'unlock', pin });
    const cookie = access.headers.get('set-cookie')!.split(';')[0];
    const preset = {
      id: '0123456789abcdef', name: 'Music',
      board: { message: '♪ ♫', style: 'tan', borderFinish: 'rustic', fontSize: 105, borderWidth: 80 },
    };
    const configuration = structuredClone(defaultConfiguration);
    const second = { id: '1111111111111111', name: 'Hello', board: { message: 'HELLO' } };
    const letterBoard = { message: 'Current', presets: [preset, second] };
    const applied = { ...configuration, moduleSettings: { ...configuration.moduleSettings, letterBoard } };
    expect((await client.write({ revision: 0, configuration: applied, pin })).status).toBe(200);
    const save = (boardSource: string) => client.writeScreenSaver(1, { ...defaultScreenSaver, boardSource }, [], cookie);
    expect((await save('0000000000000000')).status).toBe(400);
    expect(await (await save(preset.id)).json()).toMatchObject({ board: letterBoard, settings: { boardSource: preset.id } });
    const selection = { presetIds: [preset.id, second.id], randomize: true };
    const saveSelection = (presetIds: string[]) => client.writeScreenSaver(2, {
      ...defaultScreenSaver, boardSource: { ...selection, presetIds },
    }, [], cookie);
    expect((await saveSelection([second.id, '0000000000000000'])).status).toBe(400);
    expect(await (await saveSelection(selection.presetIds)).json()).toMatchObject({ settings: { boardSource: selection } });
    const remaining = { ...configuration, moduleSettings: {
      ...configuration.moduleSettings, letterBoard: { ...letterBoard, presets: [second] },
    } };
    expect(await (await client.write({ revision: 3, configuration: remaining, pin })).json()).toMatchObject({
      configuration: { screenSaver: { boardSource: { presetIds: [second.id], randomize: true } } },
    });
    expect(await (await client.write({ revision: 4, configuration, pin })).json()).toMatchObject({
      configuration: { screenSaver: { boardSource: 'current' } },
    });
  } finally {
    await client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('keeps Photos across restarts and grants QR visitors upload-only access', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-photos-'));
  let client = await startTestServer(directory);
  const request = (path = '', method = 'GET', headers = {}, body?: Uint8Array<ArrayBuffer>) =>
    fetch(client.origin + '/api/photos' + path, { method, headers: { Origin: client.origin, ...headers }, body });
  try {
    const { uploadKey } = await (await request()).json() as PhotoLibrary;
    const phone = { 'X-Forwarded-For': '192.168.1.10', 'Content-Type': 'image/jpeg' };
    const qr = { ...phone, 'X-Upload-Key': uploadKey };
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 8, 8, 0, 7, 0, 5, 0, 0xff, 0xd9]);
    expect((await request('', 'GET', qr)).status).toBe(401);
    expect((await request('', 'POST', phone, jpeg)).status).toBe(401);
    expect((await request('', 'POST', { ...qr, Origin: 'https://other.example' }, jpeg)).status).toBe(403);
    expect((await request('', 'POST', qr, jpeg.slice(0, 2))).status).toBe(415);
    expect((await request('', 'POST', qr, jpeg)).status).toBe(201);
    const access = await client.access({ action: 'unlock', pin: '123456' });
    const cookie = access.headers.get('set-cookie')!.split(';')[0];
    expect((await request('', 'POST', { ...phone, Cookie: cookie }, jpeg)).status).toBe(201);
    const { photos } = await (await request()).json() as PhotoLibrary;
    expect(photos).toHaveLength(2);
    const path = '/' + photos[0];
    expect((await request(path, 'GET', qr)).status).toBe(401);
    expect((await request(path, 'DELETE', qr)).status).toBe(401);
    expect((await request(path, 'DELETE')).status).toBe(204);
    await client.close();
    client = await startTestServer(directory);
    expect((await request('', 'POST', qr, jpeg)).status).toBe(401);
    expect(await (await request()).json()).toMatchObject({ photos: [photos[1]], removed: [photos[0]] });
    expect((await request(path, 'PUT')).status).toBe(204);
    expect(await (await request()).json()).toMatchObject({ photos, removed: [] });
    expect(new Uint8Array(await (await request(path)).arrayBuffer())).toEqual(jpeg);
    expect(await (await client.read()).json()).toMatchObject({ revision: 0 });
  } finally {
    await client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('protects whiteboard strokes, rejects stale saves and restores the board after restart', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-board-'));
  let client = await startTestServer(directory);
  const read = (headers = {}) => fetch(client.origin + '/api/whiteboard', { headers });
  const write = (revision: number, board: object, headers = {}) => fetch(client.origin + '/api/whiteboard', {
    method: 'PUT', headers: { Origin: client.origin, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ revision, board }),
  });
  const board = { width: 400, height: 600, neon: null, strokes: [
    { ink: 'Blue', width: 6, points: [{ x: 5, y: 12 }] }, { ink: null, width: 20, points: [{ x: 1, y: 2 }] },
  ] };
  try {
    expect(await (await read()).json()).toEqual({ revision: 0, board: null });
    const remote = { 'X-Forwarded-For': '192.168.1.10' };
    expect((await read(remote)).status).toBe(401);
    expect((await write(0, board, remote)).status).toBe(401);
    expect((await write(0, { ...board, strokes: [{ points: [] }] })).status).toBe(400);
    expect((await write(0, board)).status).toBe(204);
    expect((await write(0, board)).status).toBe(409);
    await client.close();
    client = await startTestServer(directory);
    expect(await (await read()).json()).toEqual({ revision: 1, board });
    expect((await write(1, { ...board, strokes: [] })).status).toBe(204);
    expect(await (await read()).json()).toEqual({ revision: 2, board: { ...board, strokes: [] } });
  } finally {
    await client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('protects music overrides, handles conflicting edits and restores them independently of the dashboard', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-music-'));
  const env = { HOMECALENDAR_GEMINI_API_KEY: 'private-key' };
  let client = await startTestServer(directory, env);
  const network = { 'X-Forwarded-For': '192.168.1.10' };
  const overrides = { gemini: 'on', musicBrainz: 'default' };
  const endpoint = () => client.origin + '/api/music-settings';
  const save = (data: object, cookie = '') => fetch(endpoint(), {
    method: 'PUT', headers: { ...network, Origin: client.origin, 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify(data),
  });
  try {
    expect((await fetch(endpoint(), { headers: network })).status).toBe(401);
    expect((await save({ revision: 0, overrides })).status).toBe(401);
    const access = await client.access({ action: 'unlock', pin: '123456' });
    const cookie = access.headers.get('Set-Cookie')!.split(';')[0];
    for (const invalid of [{ gemini: true }, { musicBrainz: 'on' }, { key: 'secret' }]) {
      expect((await save({ revision: 0, overrides: { ...overrides, ...invalid } }, cookie)).status).toBe(400);
    }
    const result = await (await save({ revision: 0, overrides }, cookie)).json();
    expect(result).toMatchObject({ revision: 1, overrides, defaults: { gemini: false } });
    expect(JSON.stringify(result)).not.toContain('private-key');
    const conflict = await save({ revision: 0, overrides: { ...overrides, gemini: 'off' } }, cookie);
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ latest: result });
    expect(await (await client.read()).json()).toMatchObject({ revision: 0 });
    await client.close();
    client = await startTestServer(directory, env);
    expect(await (await fetch(endpoint())).json()).toEqual(result);
    const reset = await save({ revision: 1, overrides: { ...overrides, gemini: 'default' } }, cookie);
    expect(await reset.json()).toMatchObject({ revision: 2, overrides: { gemini: 'default' } });
  } finally {
    await client.close();
    rmSync(directory, { recursive: true });
  }
});

it('isolates party entries, swaps votes, revokes guest links and archives the last party', async () => {
  const { unzipSync } = await import('fflate');
  const directory = mkdtempSync(join(tmpdir(), 'daylight-party-'));
  let client = await startTestServer(directory);
  const request = (path = '', method = 'GET', headers = {}, body?: Uint8Array<ArrayBuffer>) =>
    fetch(client.origin + '/api/photos' + path, { method, headers: { Origin: client.origin, ...headers }, body });
  const library = async () => (await request()).json() as Promise<PhotoLibrary>;
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 8, 8, 0, 7, 0, 5, 0, 0xff, 0xd9]);
  const phone = { 'X-Forwarded-For': '192.168.1.10', 'Content-Type': 'image/jpeg' };
  try {
    expect((await request('', 'POST', { 'Content-Type': 'image/jpeg' }, jpeg)).status).toBe(201);
    expect((await request('/party', 'PUT', phone)).status).toBe(401);
    expect((await request('/party', 'PUT', { 'X-Party-Theme': 'invalid' })).status).toBe(400);
    expect((await request('/party', 'PUT', { 'X-Party-Theme': 'nye-2027' })).status).toBe(204);
    const party = (await library()).party!;
    expect(party.photos).toEqual([]);
    const qr = { ...phone, 'X-Upload-Key': party.key, 'X-Message': encodeURIComponent('Cheers 🥂') };
    expect((await request('', 'GET', qr)).status).toBe(401);
    expect((await request('/party.zip', 'GET', qr)).status).toBe(401);
    const destination = (headers: Record<string, string>) => request('/destination', 'POST', headers);
    expect(await (await destination(qr)).json()).toEqual({ theme: 'nye-2027', sharing: false });
    expect(await (await destination({ ...phone, 'X-Upload-Key': (await library()).uploadKey })).json()).toEqual({ theme: null });
    expect((await destination(phone)).status).toBe(401);
    expect((await destination({ ...qr, Origin: 'https://other.example' })).status).toBe(403);
    expect((await request('/party', 'DELETE', qr)).status).toBe(401);
    for (let n = 0; n < 2; n++) expect((await request('', 'POST', qr, jpeg)).status).toBe(201);
    const vote = (number: string) => request('/vote', 'POST', {
      ...qr, 'X-Entry': number, 'X-Voter': 'a'.repeat(32), 'X-Award': 'Best props',
    });
    expect((await vote('3')).status).toBe(400);
    expect((await vote('1')).status).toBe(204);
    expect((await vote('2')).status).toBe(204);
    const entries = (await library()).party!.photos;
    expect(entries).toMatchObject([{ awards: [] }, { number: 2, message: 'Cheers 🥂', awards: ['Best props'] }]);
    await client.close();
    client = await startTestServer(directory);
    const resumed = (await library()).party!;
    expect(resumed.theme).toBe('nye-2027');
    expect(resumed.photos).toEqual(entries);
    expect(resumed.key).not.toBe(party.key);
    expect((await destination(qr)).status).toBe(401);
    expect((await vote('1')).status).toBe(401);
    expect((await request('/' + entries[0].id, 'DELETE')).status).toBe(204);
    expect((await request('/party', 'DELETE')).status).toBe(204);
    expect((await request('', 'POST', { ...qr, 'X-Upload-Key': resumed.key }, jpeg)).status).toBe(401);
    expect((await library()).party).toBeUndefined();
    const archive = unzipSync(new Uint8Array(await (await request('/party.zip')).arrayBuffer()));
    expect(Object.keys(archive)).toEqual(['002.jpg', 'Guestbook.txt']);
    expect(archive['002.jpg']).toEqual(jpeg);
    expect(new TextDecoder().decode(archive['Guestbook.txt'])).toContain('Best props · Cheers 🥂');
    await request('/party', 'PUT');
    expect((await library()).party!.photos).toEqual([]);
    expect((await library()).photos).toHaveLength(2);
  } finally {
    await client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('permanently deletes only confirmed removed photos and retires their party numbers', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-delete-'));
  const client = await startTestServer(directory);
  const url = client.origin + '/api/photos';
  const library = async () => (await fetch(url)).json() as Promise<PhotoLibrary>;
  const remove = async (path: string, headers = {}) =>
    (await fetch(url + '/' + path, { method: 'DELETE', headers: { Origin: client.origin, ...headers } })).status;
  const revision = async () => ({ 'X-Removed-Revision': (await library()).removedRevision });
  try {
    await fetch(url + '/party', { method: 'PUT', headers: { Origin: client.origin } });
    const guest = { Origin: client.origin, 'X-Forwarded-For': '192.168.1.10', 'X-Upload-Key': (await library()).party!.key };
    const upload = () => fetch(url, { method: 'POST', headers: { ...guest, 'Content-Type': 'image/jpeg' },
      body: new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 8, 8, 0, 7, 0, 5, 0, 0xff, 0xd9]) });
    for (let i = 0; i < 4; i++) await upload();
    const [keep, first, second, last] = (await library()).photos;
    expect((await fetch(url + '/vote', { method: 'POST', headers: {
      ...guest, 'X-Voter': 'a'.repeat(32), 'X-Award': 'Funniest', 'X-Entry': '4',
    } })).status).toBe(204);
    expect(await remove('removed/' + keep)).toBe(404);
    await remove(first);
    await remove(last);
    expect(await remove('removed/' + last, guest)).toBe(401);
    const access = await client.access({ action: 'unlock', pin: '123456' });
    const Cookie = access.headers.get('set-cookie')!.split(';')[0];
    expect(await remove('removed/' + last, { Cookie, Origin: 'https://other.example' })).toBe(403);
    expect(await remove('removed/' + last)).toBe(204);
    expect((await fetch(url + '/' + last)).status).toBe(404);
    expect((await library()).removed).toEqual([first]);
    await upload();
    expect((await library()).party!.photos.at(-1)).toMatchObject({ number: 5, awards: [] });
    const stale = await revision();
    await remove(second);
    expect(await remove('removed', stale)).toBe(409);
    expect((await library()).removed).toEqual([first, second]);
    expect(await remove('removed', await revision())).toBe(204);
    expect((await fetch(url + '/' + first)).status).toBe(404);
    expect((await fetch(url + '/' + second)).status).toBe(404);
    expect((await fetch(url + '/' + keep)).status).toBe(200);
    expect((await library()).removed).toEqual([]);
  } finally {
    await client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('keeps accepting regular and party uploads past 100 and includes later entries in votes and downloads', async () => {
  const { unzipSync } = await import('fflate');
  const directory = mkdtempSync(join(tmpdir(), 'daylight-large-party-'));
  const client = await startTestServer(directory);
  const url = client.origin + '/api/photos';
  const Origin = client.origin;
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 8, 8, 0, 7, 0, 5, 0, 0xff, 0xd9]);
  try {
    await fetch(url + '/party', { method: 'PUT', headers: { Origin } });
    const initial = await fetch(url);
    const { party, uploadKey } = await initial.json() as PhotoLibrary;
    const conditional = () => fetch(url, { headers: { 'If-None-Match': initial.headers.get('etag')! } });
    expect((await conditional()).status).toBe(304);
    const guest = { Origin, 'X-Forwarded-For': '192.168.1.10', 'X-Upload-Key': party!.key };
    for (let i = 1; i <= 102; i++) {
      const headers = { ...guest, 'Content-Type': 'image/jpeg', 'X-Upload-Key': i === 102 ? uploadKey : party!.key };
      expect((await fetch(url, { method: 'POST', headers, body: jpeg })).status).toBe(201);
    }
    const updated = await conditional();
    const library = await updated.json() as PhotoLibrary;
    expect(library.photos).toHaveLength(102);
    expect(library.party?.photos).toHaveLength(101);
    const vote = await fetch(url + '/vote', { method: 'POST', headers: {
      ...guest, 'X-Voter': 'b'.repeat(32), 'X-Entry': '101', 'X-Award': 'Funniest',
    } });
    expect(vote.status).toBe(204);
    expect((await fetch(url, { headers: { 'If-None-Match': updated.headers.get('etag')! } })).status).toBe(200);
    const archive = unzipSync(new Uint8Array(await (await fetch(url + '/party.zip')).arrayBuffer()));
    expect(archive['101.jpg']).toEqual(jpeg);
    expect(new TextDecoder().decode(archive['Guestbook.txt'])).toContain('101.jpg · Funniest');
  } finally {
    await client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('preserves an active party when upgrading from the original schema', async () => {
  const { openParty } = await import('./photo-party.ts');
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`
      CREATE TABLE photos (id TEXT PRIMARY KEY, jpeg BLOB, removed INTEGER);
      CREATE TABLE photo_party (started INTEGER NOT NULL);
      CREATE TABLE party_photos (id TEXT PRIMARY KEY);
      INSERT INTO photos VALUES ('saved', NULL, 0);
      INSERT INTO photo_party VALUES (123);
      INSERT INTO party_photos VALUES ('saved');
    `);
    expect(openParty(db).wall()).toMatchObject({
      started: 123, theme: 'nye-2027', photos: [{ id: 'saved', message: '' }],
    });
  } finally {
    db.close();
  }
});

it('keeps separate albums and limits guest sharing to the chosen party until revoked', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-albums-'));
  let client = await startTestServer(directory);
  const request = (path = '', method = 'GET', headers = {}, body?: Uint8Array<ArrayBuffer>) =>
    fetch(client.origin + '/api/photos' + path, { method, headers: { Origin: client.origin, ...headers }, body });
  const library = async (headers = {}) => (await request('', 'GET', headers)).json() as Promise<PhotoLibrary>;
  const phone = { 'X-Forwarded-For': '192.168.1.10' };
  async function unlock() {
    const response = await client.access({ action: 'unlock', pin: '123456' });
    return { ...phone, Cookie: response.headers.get('set-cookie')!.split(';')[0] };
  }
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 8, 8, 0, 7, 0, 5, 0, 0xff, 0xd9]);
  async function postPhoto() {
    const key = (await library()).party!.key;
    const headers = { ...phone, 'X-Upload-Key': key, 'Content-Type': 'image/jpeg', 'X-Message': 'Private note' };
    expect((await request('', 'POST', headers, jpeg)).status).toBe(201);
    return key;
  }
  const shared = (key: string, path = '') => request('/shared' + path, 'POST', { ...phone, 'X-Album-Key': key });
  try {
    await request('/party', 'PUT');
    const key = await postPhoto();
    const first = (await library()).party!.photos[0];
    const album = (await library()).albums![0];
    const endpoint = '/albums/' + album.id;
    expect((await shared(key)).status).toBe(403);
    const host = await unlock();
    expect((await request(endpoint + '/sharing', 'PUT', phone)).status).toBe(401);
    expect((await request(endpoint + '/sharing', 'PUT', host)).status).toBe(204);
    const link = (await library(host)).albums![0].shareKey!;
    expect(link).toMatch(/^album-/);
    const liveView = await shared(key);
    const poll = () => request('/shared', 'POST', {
      ...phone, 'X-Album-Key': key, 'X-Album-Revision': liveView.headers.get('etag')!,
    });
    expect((await poll()).status).toBe(204);
    expect(await liveView.json()).toEqual({
      theme: 'nye-2027', live: true, started: album.started, timeZone: defaultConfiguration.regionalPreferences.timeZone,
      photos: [{ id: first.id, number: 1, awards: [] }],
    });
    expect((await shared(link, '/' + first.id)).status).toBe(200);
    expect((await request(endpoint + '/' + first.id, 'GET', host)).status).toBe(200);
    expect((await request(endpoint + '/' + first.id, 'GET', { ...phone, 'X-Album-Key': link })).status).toBe(401);
    expect((await request('/vote', 'POST', {
      ...phone, 'X-Upload-Key': key, 'X-Voter': 'c'.repeat(32), 'X-Entry': '1', 'X-Award': 'Best props',
    })).status).toBe(204);
    expect(await (await poll()).json()).toMatchObject({ photos: [{ awards: ['Best props'] }] });
    first.awards.push('Best props');
    expect((await request(endpoint + '.zip', 'GET', { ...phone, 'X-Album-Key': link })).status).toBe(401);
    await request('/party', 'DELETE');
    expect((await shared(key)).status).toBe(403);
    await request('/party', 'PUT');
    const newKey = await postPhoto();
    const second = (await library()).party!.photos[0];
    expect(second.number).toBe(1);
    expect((await shared(newKey)).status).toBe(403);
    expect((await shared(link, '/' + second.id)).status).toBe(404);
    expect((await request(endpoint + '/' + second.id)).status).toBe(404);
    expect((await library()).albums).toMatchObject([{ live: true, count: 1 }, { live: false, count: 1 }]);
    await client.close();
    client = await startTestServer(directory);
    expect(await (await request(endpoint)).json()).toEqual([first]);
    expect((await request(endpoint + '.zip')).status).toBe(200);
    expect((await shared(link)).status).toBe(200);
    await request('/' + first.id, 'DELETE');
    expect((await shared(link, '/' + first.id)).status).toBe(404);
    expect((await request(endpoint + '/' + first.id)).status).toBe(404);
    await request('/' + first.id, 'PUT');
    expect((await request(endpoint + '/sharing', 'DELETE', await unlock())).status).toBe(204);
    expect((await shared(link)).status).toBe(403);
    expect((await shared(link, '/' + first.id)).status).toBe(403);
  } finally {
    await client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('recovers the last ended party on upgrade without reopening its guest link', async () => {
  const { openParty } = await import('./photo-party.ts');
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`
      CREATE TABLE photos (id TEXT PRIMARY KEY, jpeg BLOB, removed INTEGER);
      CREATE TABLE party_photos (id TEXT PRIMARY KEY, message TEXT NOT NULL);
      CREATE TABLE party_votes (voter TEXT, category TEXT, entry INTEGER);
      INSERT INTO photos VALUES ('saved', NULL, 0);
      INSERT INTO party_photos VALUES ('saved', 'Hello');
      INSERT INTO party_votes VALUES ('v', 'Funniest', 1);
    `);
    const party = openParty(db);
    expect(party.wall()).toBeUndefined();
    expect(party.albums()).toMatchObject([{ live: false, count: 1, started: 0 }]);
    expect(party.snapshots(1)).toMatchObject([{ message: 'Hello', awards: ['Funniest'] }]);
    expect(openParty(db).albums()).toHaveLength(1);
  } finally {
    db.close();
  }
});

it('limits Guest Wi-Fi to unlocked hosts and an explicitly enabled live wall', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-wifi-'));
  const client = await startTestServer(directory);
  const origin = client.origin;
  const wifi = (method: string, headers = {}, data?: object) => fetch(origin + '/api/guest-wifi', {
    method, headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data),
  });
  const wall = { 'X-Party-Wall': '1' };
  const network = { revision: 0, ssid: 'Fête;NYE', password: 'Party:2027!', showOnWall: false };
  try {
    expect((await wifi('GET')).status).toBe(401);
    expect((await wifi('PUT', {}, network)).status).toBe(401);
    const access = await client.access({ action: 'unlock', pin: '123456' });
    const host = { Cookie: access.headers.get('set-cookie')!.split(';')[0] };
    expect((await wifi('PUT', { ...host, Origin: 'https://other.example' }, network)).status).toBe(403);
    expect((await wifi('PUT', host, { ...network, password: '' })).status).toBe(400);
    const saved = await wifi('PUT', host, network);
    expect(await saved.json()).toEqual({ revision: 1, ssid: network.ssid, showOnWall: false });
    const qr = await wifi('POST', host);
    expect(qr.headers.get('cache-control')).toBe('no-store');
    const code = await qr.json() as WifiCode;
    expect(code.rows[0]).toMatch(/^11111110/);
    expect((await wifi('PUT', host, network)).status).toBe(409);
    const enable = { ...network, revision: 1, password: '', showOnWall: true };
    expect((await wifi('PUT', host, { ...enable, ssid: 'different' })).status).toBe(400);
    expect((await wifi('PUT', host, enable)).status).toBe(200);
    expect((await wifi('POST', wall)).status).toBe(404);
    const photos = origin + '/api/photos';
    await fetch(photos + '/party', { method: 'PUT', headers: { Origin: origin, 'X-Party-Theme': 'nye-2027' } });
    const live = await fetch(photos);
    const library = await live.json() as PhotoLibrary;
    expect(library.party?.wifiRevision).toBe(2);
    expect(JSON.stringify(library)).not.toContain(network.ssid);
    expect((await wifi('POST', { ...wall, 'X-Forwarded-For': '192.168.1.10', 'X-Upload-Key': library.party!.key })).status).toBe(403);
    expect(await (await wifi('POST', wall)).json()).toEqual(code);
    expect((await wifi('PUT', host, { ...enable, revision: 2, showOnWall: false })).status).toBe(200);
    expect((await wifi('POST', wall)).status).toBe(404);
    const hidden = await fetch(photos, { headers: { 'If-None-Match': live.headers.get('etag')! } });
    expect(hidden.status).toBe(200);
    expect((await hidden.json() as PhotoLibrary).party?.wifiRevision).toBeUndefined();
    expect((await wifi('PUT', host, { revision: 3, action: 'forget' })).status).toBe(200);
    expect((await wifi('POST', host)).status).toBe(404);
  } finally {
    await client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it.each(['keep', 'delete'])('requires a fresh PIN to delete an ended album and %s its photos', async mode => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-delete-album-'));
  const client = await startTestServer(directory);
  try {
    const login = await client.access({ action: 'unlock', pin: '123456' });
    const host = { 'X-Forwarded-For': '192.168.1.10', Cookie: login.headers.get('set-cookie')!.split(';')[0] };
    const request = (path: string, method: string, headers = {}, body?: Uint8Array<ArrayBuffer>) =>
      fetch(client.origin + '/api/photos' + path, { method, headers: { Origin: client.origin, ...headers }, body });
    const library = async (headers = {}) => (await request('', 'GET', headers)).json() as Promise<PhotoLibrary>;
    await request('/party', 'PUT');
    const live = await library();
    const album = live.albums![0];
    const path = '/albums/' + album.id;
    const guest = { 'X-Upload-Key': live.party!.key };
    const jpeg = new Uint8Array([255, 216, 255, 192, 0, 8, 8, 0, 7, 0, 5, 0, 255, 217]);
    for (const headers of [{}, guest, guest]) {
      expect((await request('', 'POST', { ...headers, 'Content-Type': 'image/jpeg', 'X-Message': 'Hello' }, jpeg)).status).toBe(201);
    }
    await request('/vote', 'POST', { ...guest, 'X-Voter': 'a'.repeat(32), 'X-Award': 'Best props', 'X-Entry': '1' });
    await request(path + '/sharing', 'PUT', host);
    const remove = (revision: string, extra = {}) => request(path, 'DELETE', {
      ...host, 'X-Album-Revision': revision, 'X-Album-Photos': mode, 'X-Edit-Pin': '123456', ...extra,
    });
    expect((await remove(album.id + '-' + live.removedRevision)).status).toBe(409);
    await request('/party', 'DELETE');
    const before = await library(host);
    const [other, visible, removed] = before.photos;
    const link = before.albums![0].shareKey!;
    await request('/' + removed, 'DELETE');
    expect((await remove(before.albums![0].deleteRevision!)).status).toBe(409);
    const current = (await library(host)).albums![0];
    expect(current).toMatchObject({ count: 1, removedCount: 1 });
    const revision = current.deleteRevision!;
    expect((await remove(revision, { Cookie: '' })).status).toBe(401);
    expect((await remove(revision, { 'X-Album-Photos': 'unknown' })).status).toBe(400);
    expect((await remove(revision, { 'X-Edit-Pin': '' })).status).toBe(401);
    expect((await remove(revision, { 'X-Edit-Pin': '000000' })).status).toBe(401);
    expect(await (await request(path, 'GET')).json()).toMatchObject([{ message: 'Hello', awards: ['Best props'] }]);
    expect((await remove(revision)).status).toBe(204);
    const after = await library();
    expect(after.albums).toBeUndefined();
    expect(after.photos).toEqual(mode === 'keep' ? [other, visible] : [other]);
    expect(after.removed).toEqual(mode === 'keep' ? [removed] : []);
    expect((await request('/shared', 'POST', { 'X-Album-Key': link })).status).toBe(403);
    expect((await request(path, 'GET')).status).toBe(404);
    expect((await remove(revision)).status).toBe(409);
  } finally {
    await client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('ranks active party votes independently, shares first place and drops removed photos', async () => {
  const { openParty } = await import('./photo-party.ts');
  const { awards } = await import('../src/domain/photos.ts');
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`CREATE TABLE photos (id TEXT PRIMARY KEY, jpeg BLOB, removed INTEGER);
      INSERT INTO photos VALUES ('first', NULL, 0), ('second', NULL, 0);`);
    const party = openParty(db);
    party.start('nye-2027');
    party.add('first', '');
    party.add('second', '');
    const a = 'a'.repeat(32);
    const b = 'b'.repeat(32);
    for (const award of awards) expect(party.vote(a, award, 1)).toBe(true);
    expect(party.vote(b, 'Most photogenic', 2)).toBe(true);
    expect(party.wall()?.photos).toMatchObject([
      { awards, votes: { 'Most photogenic': 1, 'Most likely to slay it in 2028': 1 } },
      { awards: ['Most photogenic'], votes: { 'Most photogenic': 1 } },
    ]);
    expect(party.vote(a, 'Most photogenic', 2)).toBe(true);
    expect(party.wall()?.photos[1].votes).toEqual({ 'Most photogenic': 2 });
    expect(party.wall()?.photos[0].awards).not.toContain('Most photogenic');
    db.exec("UPDATE photos SET removed=1 WHERE id='second'");
    expect(party.ballot()).toEqual([{ number: 1 }]);
    expect(party.wall()?.photos[0].votes).not.toHaveProperty('Most photogenic');
    expect(party.snapshots(1)[0]).not.toHaveProperty('votes');
  } finally {
    db.close();
  }
});
