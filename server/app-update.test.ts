import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync, utimesSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { openActivity } from './activity';
import { isNewerRelease, openAppUpdate } from './app-update';

it('compares release tags numerically and rejects unsupported tags', () => {
  expect(isNewerRelease('v0.1.9', 'v0.1.10')).toBe(true);
  expect(isNewerRelease('v1.9.0', 'v2.0.0')).toBe(true);
  expect(isNewerRelease('v0.1.10', 'v0.1.9')).toBe(false);
  expect(isNewerRelease('v0.1.9', 'v0.1.9')).toBe(false);
  expect(isNewerRelease('v0.1.9', 'v0.2.0-beta')).toBe(false);
});

it('queues one verified GitHub update from the same origin after unlocking, including LAN requests', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'daylight-update-route-'));
  mkdirSync(join(dir, 'deploy'));
  writeFileSync(join(dir, 'deploy/release-version'), 'v0.1.3\n');
  const servicePath = join(dir, 'updater.path');
  writeFileSync(servicePath, '');
  const requestProvider = vi.fn<typeof fetch>(async () => Response.json({
    tag_name: 'v0.1.4', assets: [{ name: 'daylight.tar.gz', digest: 'sha256:' + 'a'.repeat(64) }],
    body: '\n## What’s new\n\n- See upcoming changes.\n',
  }));
  const database = new DatabaseSync(':memory:');
  const activity = openActivity(database);
  const { handle } = openAppUpdate(dir, dir, (request) => request.headers.cookie === 'admin=test',
    { activity, requestProvider, servicePath, statusPath: join(dir, 'status') });
  const server = createServer((request, response) => void handle(request, response)).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
    const origin = `http://127.0.0.1:${address.port}`;
    const endpoint = origin + '/api/update';
    const trigger = join(dir, 'update-request');
    const queue = (requestOrigin = origin, cookie?: string) => fetch(endpoint, {
      method: 'POST', headers: { Origin: requestOrigin, 'X-Forwarded-For': '192.168.1.10', ...(cookie && { Cookie: cookie }) },
    });
    expect(await (await fetch(endpoint)).json()).toMatchObject({
      current: 'v0.1.3', latest: 'v0.1.4', available: true, enabled: true,
      releaseNotes: '## What’s new\n\n- See upcoming changes.',
    });
    expect((await queue()).status).toBe(401);
    expect((await fetch(endpoint, { headers: { 'X-Forwarded-For': '192.168.1.10' } })).status).toBe(401);
    expect((await queue('https://unrelated.test', 'admin=test')).status).toBe(403);
    expect(existsSync(trigger)).toBe(false);
    expect(activity.snapshot().logs).toEqual([]);
    writeFileSync(join(dir, 'status'), 'Daylight is up to date.\n');
    expect((await queue(origin, 'admin=test')).status).toBe(202);
    expect((await queue(origin, 'admin=test')).status).toBe(202);
    expect(existsSync(trigger)).toBe(true);
    expect(activity.snapshot().logs).toMatchObject([
      { source: 'system', level: 'info', message: 'Daylight update requested from v0.1.3 to v0.1.4.' },
      { source: 'system', level: 'info', message: 'Daylight is up to date.' },
    ]);
    expect(await (await fetch(endpoint)).json()).toMatchObject({ status: 'Installing update…' });
    const progress = 'Step 2 of 8: downloading v0.1.4…';
    writeFileSync(join(dir, 'status'), progress);
    expect(await (await fetch(endpoint)).json()).toMatchObject({ updating: true, status: progress });
    const earlier = new Date(Date.now() - 185_000);
    utimesSync(trigger, earlier, earlier);
    for (let read = 0; read < 2; read++) {
      expect(await (await fetch(endpoint)).json()).toMatchObject({ elapsedSeconds: expect.any(Number), stalled: true });
    }
    rmSync(trigger);
    writeFileSync(join(dir, 'status'), 'Update failed while downloading v0.1.4 (HTTP 503). The previous version was kept.');
    expect(requestProvider).toHaveBeenCalledTimes(1);
    requestProvider.mockResolvedValueOnce(Response.json({
      tag_name: 'v0.1.5', assets: [{ name: 'daylight.tar.gz', digest: 'sha256:' + 'b'.repeat(64) }],
    }));
    const refreshed = await (await fetch(endpoint + '?refresh=1')).json();
    expect(refreshed).toMatchObject({ latest: 'v0.1.5', available: true });
    expect(refreshed).not.toHaveProperty('releaseNotes');
    expect(requestProvider).toHaveBeenLastCalledWith(expect.stringContaining('/latest?refresh='), expect.any(Object));
    expect(await (await fetch(endpoint)).json()).toMatchObject({ latest: 'v0.1.5' });
    expect(requestProvider).toHaveBeenCalledTimes(2);
    requestProvider.mockResolvedValueOnce(Response.json({
      tag_name: 'v0.1.6', body: 'Pending release', assets: [{ name: 'daylight.tar.gz' }],
    }));
    const unverified = await (await fetch(endpoint + '?refresh=1')).json();
    expect(unverified).toMatchObject({ available: false });
    expect(unverified).not.toHaveProperty('releaseNotes');
    expect(unverified).toMatchObject({ error: expect.stringContaining('checksum') });
    requestProvider.mockResolvedValueOnce(new Response(null, { status: 403 }));
    const failed = await (await fetch(endpoint + '?refresh=1')).json();
    expect(failed).toMatchObject({ error: 'GitHub returned HTTP 403.', checkedAt: expect.any(Number) });
    expect(activity.snapshot().logs.filter(({ level }) => level === 'error')).toMatchObject([
      { message: 'Update check failed. GitHub returned HTTP 403.' },
      { message: expect.stringContaining('checksum') },
      { message: expect.stringContaining('downloading v0.1.4 (HTTP 503)') },
      { message: expect.stringContaining('3 minutes') },
    ]);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    database.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('protects diagnostics and queues a single authenticated restart without racing an update', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'daylight-restart-route-'));
  mkdirSync(join(dir, 'deploy'));
  writeFileSync(join(dir, 'deploy/release-version'), 'v0.1.9\n');
  const trigger = join(dir, 'update-request');
  const restart = vi.fn();
  const database = new DatabaseSync(':memory:');
  const activity = openActivity(database);
  const { handle } = openAppUpdate(dir, dir, (request) => request.headers.cookie === 'admin=test', {
    activity,
    restart, servicePath: join(dir, 'deploy/release-version'),
    requestProvider: vi.fn(async () => Response.json({
      tag_name: 'v0.1.10', assets: [{ name: 'daylight.tar.gz', digest: 'sha256:' + 'a'.repeat(64) }],
    })),
  });
  const server = createServer((request, response) => void handle(request, response)).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
    const origin = `http://127.0.0.1:${address.port}`;
    const network = { 'X-Forwarded-For': '192.168.1.10' };
    const authorized = { ...network, Cookie: 'admin=test', Origin: origin };
    const get = (headers: Record<string, string>) => fetch(origin + '/api/system', { headers }).then((response) => response.json());
    const request = (path: string, headers: Record<string, string>) => fetch(origin + path, { method: 'POST', headers });

    expect((await fetch(origin + '/api/system', { headers: network })).status).toBe(401);
    expect((await fetch(origin + '/api/system?view=manage')).status).toBe(401);
    const summary = await get(authorized) as { startedAt: number; nodeVersion?: string };
    expect(summary).toMatchObject({ version: 'v0.1.9', restartEnabled: true, startedAt: expect.any(Number) });
    expect(summary.nodeVersion).toBe(process.version);
    expect(await get(authorized)).toMatchObject({ nodeVersion: process.version, residentBytes: expect.any(Number) });
    expect((await request('/api/restart', { ...network, Origin: origin })).status).toBe(401);
    expect((await request('/api/restart', { ...authorized, Origin: 'https://unrelated.test' })).status).toBe(403);
    writeFileSync(trigger, '');
    expect((await request('/api/restart', authorized)).status).toBe(409);
    expect(restart).not.toHaveBeenCalled();
    expect(activity.snapshot().logs).toEqual([]);
    rmSync(trigger);

    const accepted = await request('/api/restart', authorized);
    expect(accepted.status).toBe(202);
    expect(await accepted.json()).toEqual({ startedAt: summary.startedAt });
    expect(restart).toHaveBeenCalledTimes(1);
    expect((await request('/api/restart', authorized)).status).toBe(409);
    expect((await request('/api/update', authorized)).status).toBe(409);
    expect(existsSync(trigger)).toBe(false);
    expect(activity.snapshot().logs).toMatchObject([
      { source: 'system', level: 'info', message: 'Daylight service restart requested.' },
    ]);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    database.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it.each(['shutdown', 'reboot', 'games'])('only queues Pi %s for an unlocked same-origin POST and coordinates with restart and update', async (action) => {
  const dir = mkdtempSync(join(tmpdir(), 'daylight-shutdown-route-'));
  const runtime = join(dir, 'run');
  const inspectGames = vi.fn(async () => 'ready');
  const inspectGamesLibrary = vi.fn(async () => ({ systems: 12, games: 345, partial: false }));
  const powerTrigger = join(runtime, action + '-request');
  const updateTrigger = join(dir, 'update-request');
  mkdirSync(runtime);
  mkdirSync(join(dir, 'deploy'));
  const release = join(dir, 'deploy/release-version');
  writeFileSync(release, 'v0.1.9\n');
  const database = new DatabaseSync(':memory:');
  const activity = openActivity(database);
  const { handle } = openAppUpdate(dir, dir, (request) => request.headers.cookie === 'admin=test', {
    activity,
    restart: vi.fn(), shutdownDirectory: runtime, rebootDirectory: runtime, gamesDirectory: runtime, inspectGames, inspectGamesLibrary, servicePath: release,
    requestProvider: vi.fn(async () => Response.json({
      tag_name: 'v0.1.10', assets: [{ name: 'daylight.tar.gz', digest: 'sha256:' + 'a'.repeat(64) }],
    })),
  });
  const server = createServer((request, response) => void handle(request, response)).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
    const origin = `http://127.0.0.1:${address.port}`;
    const headers = { Origin: origin, Cookie: 'admin=test', 'X-Forwarded-For': '192.168.1.10' };
    const post = (action: string, requestHeaders = headers) => fetch(`${origin}/api/${action}`, { method: 'POST', headers: requestHeaders });
    const system = () => fetch(`${origin}/api/system?view=manage`, { headers }).then((response) => response.json());
    expect(await system()).toMatchObject({ shutdownEnabled: true, rebootEnabled: true, shutdownPending: false, rebootPending: false });
    expect((await fetch(`${origin}/api/${action}`, { headers })).status).toBe(405);
    expect((await post(action, { ...headers, Cookie: '' })).status).toBe(401);
    expect((await post(action, { ...headers, Origin: 'https://unrelated.test' })).status).toBe(403);
    if (action === 'games') {
      expect(await system()).toMatchObject({ gamingDrive: 'ready' });
      const library = () => fetch(`${origin}/api/games-library`, { headers }).then(response => response.json());
      expect(inspectGamesLibrary).not.toHaveBeenCalled();
      expect((await fetch(`${origin}/api/games-library`, { headers: { ...headers, Cookie: '' } })).status).toBe(401);
      expect(await library()).toEqual({ library: { systems: 12, games: 345, partial: false } });
      inspectGamesLibrary.mockRejectedValueOnce(new Error('read failed'));
      expect(await library()).toEqual({ library: null });
      expect(await library()).toEqual({ library: { systems: 12, games: 345, partial: false } });
      inspectGames.mockResolvedValueOnce('missing').mockRejectedValueOnce(new Error('lsblk failed'));
      expect((await post(action)).status).toBe(409);
      expect((await post(action)).status).toBe(409);
    }
    writeFileSync(updateTrigger, '');
    expect((await post(action)).status).toBe(409);
    expect(existsSync(powerTrigger)).toBe(false);
    expect(activity.snapshot().logs).toEqual([]);
    rmSync(updateTrigger);
    expect((await post(action)).status).toBe(202);
    expect(existsSync(powerTrigger)).toBe(true);
    expect(await system()).toMatchObject({ [action + 'Pending']: true });
    expect((await post(action)).status).toBe(409);
    expect((await post(action === 'shutdown' ? 'reboot' : 'shutdown')).status).toBe(409);
    expect((await post('restart')).status).toBe(409);
    expect((await post('update')).status).toBe(409);
    expect(existsSync(updateTrigger)).toBe(false);
    expect(activity.snapshot().logs).toMatchObject([
      { source: 'system', level: 'info', message: `Raspberry Pi ${action} requested.` },
    ]);
    rmSync(powerTrigger);
    expect(await system()).toMatchObject({ [action + 'Pending']: false });
    expect((await post('restart')).status).toBe(202);
    expect((await post(action)).status).toBe(409);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    database.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('records updater outcomes with their original timestamps and deduplicates them across restarts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'daylight-updater-log-'));
  const dbPath = join(dir, 'layout.sqlite');
  const statusPath = join(dir, 'status');
  const start = (database: DatabaseSync) => {
    const activity = openActivity(database);
    return {
      activity,
      ...openAppUpdate(dir, dir, () => false, { activity, statusPath, restart: vi.fn() }),
    };
  };
  let database = new DatabaseSync(dbPath);
  try {
    mkdirSync(join(dir, 'deploy'));
    writeFileSync(join(dir, 'deploy/release-version'), 'v0.1.4\n');
    const first = start(database);
    writeFileSync(statusPath, 'Installing update…\n');
    first.serviceStarted();
    expect(first.activity.snapshot().logs.map(({ message }) => message)).toEqual(['Daylight service started (v0.1.4).']);

    const installedAt = 1_767_225_600;
    writeFileSync(statusPath, 'Updated to v0.1.4.\n');
    utimesSync(statusPath, installedAt, installedAt);
    first.syncUpdateResult();
    first.syncUpdateResult();
    expect(first.activity.snapshot().logs).toMatchObject([
      { source: 'system', level: 'info', message: 'Updated to v0.1.4.', createdAt: installedAt * 1000 },
      { source: 'system', level: 'info', message: 'Daylight service started (v0.1.4).' },
    ]);

    database.close();
    database = new DatabaseSync(dbPath);
    const restarted = start(database);
    restarted.syncUpdateResult();
    expect(restarted.activity.snapshot().logs).toHaveLength(2);

    const skipped = 'Update skipped. Installed v0.1.4. GitHub reported v0.1.4.';
    writeFileSync(statusPath, skipped);
    restarted.syncUpdateResult();
    expect(restarted.activity.snapshot().logs[0]).toMatchObject({ level: 'info', message: skipped });

    const failure = 'Update failed. The previous version was kept.';
    writeFileSync(statusPath, failure + '\n');
    restarted.syncUpdateResult();
    restarted.syncUpdateResult();
    expect(restarted.activity.snapshot().logs).toHaveLength(4);
    expect(restarted.activity.snapshot().logs[0]).toMatchObject({ source: 'system', level: 'error', message: failure });
  } finally {
    database.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('requires authorization and a current favorite before writing the one-time games request', async () => {
  const root = mkdtempSync(join(tmpdir(), 'direct-play-'));
  try {
    mkdirSync(join(root, 'deploy'));
    writeFileSync(join(root, 'deploy/release-version'), 'v0.1.76');
    const id = 'a'.repeat(24);
    const inspectGamesLibrary = vi.fn(async () => ({
      directPlay: true, systems: 1, games: 1, partial: false, favorites: [{ id, name: 'One', system: 'nes' }],
    }));
    const route = openAppUpdate(root, root, request => request.headers.cookie === 'admin', {
      gamesDirectory: root, inspectGames: async () => 'ready', inspectGamesLibrary,
    });
    async function post(favorite: string, cookie = 'admin') {
      const request = { method: 'POST', url: '/api/games?favorite=' + favorite,
        headers: { cookie, host: 'localhost', origin: 'http://localhost' } } as IncomingMessage;
      const response = { writeHead: vi.fn().mockReturnThis(), end: vi.fn() };
      await route.handle(request, response as unknown as ServerResponse);
      return response.writeHead.mock.calls[0][0];
    }
    expect(await post(id, '')).toBe(401);
    expect(await post('../bad')).toBe(400);
    expect(inspectGamesLibrary).not.toHaveBeenCalled();
    expect(await post('b'.repeat(24))).toBe(409);
    expect(await post(id)).toBe(202);
    expect(readFileSync(join(root, 'games-request'), 'utf8')).toBe(id);
    expect(await post(id)).toBe(409);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
