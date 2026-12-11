import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { openLayout } from './layout.ts';
import { defaultConfiguration, type LayoutSnapshot, type RegionalPreferences } from '../src/domain/dashboard.ts';

async function startTestServer(directory: string) {
  const layout = openLayout(directory, '123456');
  const server = createServer(layout.handle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a TCP port.');
  const origin = `http://127.0.0.1:${address.port}`;
  return {
    access: (data: object, cookie?: string) => fetch(`${origin}/api/access`, {
      method: 'PUT', headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
      body: JSON.stringify(data),
    }),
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
    const wallAppearance = { theme: 'dark', textSize: 'extra-large', appTransition: 'fade' };
    expect((await client.writePreferences({ revision: 1, wallAppearance })).status).toBe(401);
    expect((await client.writePreferences({ revision: 1, wallAppearance: { theme: 'neon' } }, cookie)).status).toBe(400);
    expect((await client.writePreferences({ revision: 1, wallAppearance: { theme: 'system' } }, cookie)).status).toBe(400);
    expect((await client.writePreferences({ revision: 1, wallAppearance }, cookie, network)).status).toBe(403);
    expect((await client.write({ revision: 1, configuration: { ...layout.configuration, wallAppearance } }, undefined, cookie)).status).toBe(403);
    expect((await client.writePreferences({ revision: 1, wallAppearance: { appTransition: 'swipe' } }, cookie)).status).toBe(400);
    expect((await client.write({ revision: 1, configuration: { ...layout.configuration, wallAppearance: { appTransition: 'instant' } } }, undefined, cookie)).status).toBe(403);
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
