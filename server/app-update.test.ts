import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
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
  const handler = openAppUpdate(dir, dir, (request) => request.headers.cookie === 'admin=test',
    { requestProvider, servicePath, statusPath: join(dir, 'status') });
  const server = createServer((request, response) => void handler(request, response)).listen(0, '127.0.0.1');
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
    expect((await queue(origin, 'admin=test')).status).toBe(202);
    expect((await queue(origin, 'admin=test')).status).toBe(202);
    expect(existsSync(trigger)).toBe(true);
    expect(await (await fetch(endpoint)).json()).toMatchObject({ status: 'Installing update…' });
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
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  }
});

it('protects diagnostics and queues a single authenticated restart without racing an update', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'daylight-restart-route-'));
  mkdirSync(join(dir, 'deploy'));
  writeFileSync(join(dir, 'deploy/release-version'), 'v0.1.9\n');
  const trigger = join(dir, 'update-request');
  const restart = vi.fn();
  const handler = openAppUpdate(dir, dir, (request) => request.headers.cookie === 'admin=test', {
    restart, servicePath: join(dir, 'deploy/release-version'),
    requestProvider: vi.fn(async () => Response.json({
      tag_name: 'v0.1.10', assets: [{ name: 'daylight.tar.gz', digest: 'sha256:' + 'a'.repeat(64) }],
    })),
  });
  const server = createServer((request, response) => void handler(request, response)).listen(0, '127.0.0.1');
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
    rmSync(trigger);

    const accepted = await request('/api/restart', authorized);
    expect(accepted.status).toBe(202);
    expect(await accepted.json()).toEqual({ startedAt: summary.startedAt });
    expect(restart).toHaveBeenCalledTimes(1);
    expect((await request('/api/restart', authorized)).status).toBe(409);
    expect((await request('/api/update', authorized)).status).toBe(409);
    expect(existsSync(trigger)).toBe(false);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  }
});

it('only queues Pi shutdown for an unlocked same-origin POST and coordinates with restart and update', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'daylight-shutdown-route-'));
  const runtime = join(dir, 'run');
  const shutdownTrigger = join(runtime, 'shutdown-request');
  const updateTrigger = join(dir, 'update-request');
  mkdirSync(runtime);
  mkdirSync(join(dir, 'deploy'));
  const release = join(dir, 'deploy/release-version');
  writeFileSync(release, 'v0.1.9\n');
  const handler = openAppUpdate(dir, dir, (request) => request.headers.cookie === 'admin=test', {
    restart: vi.fn(), shutdownDirectory: runtime, servicePath: release,
    requestProvider: vi.fn(async () => Response.json({
      tag_name: 'v0.1.10', assets: [{ name: 'daylight.tar.gz', digest: 'sha256:' + 'a'.repeat(64) }],
    })),
  });
  const server = createServer((request, response) => void handler(request, response)).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
    const origin = `http://127.0.0.1:${address.port}`;
    const headers = { Origin: origin, Cookie: 'admin=test', 'X-Forwarded-For': '192.168.1.10' };
    const post = (action: string, requestHeaders = headers) => fetch(`${origin}/api/${action}`, { method: 'POST', headers: requestHeaders });
    const system = () => fetch(`${origin}/api/system?view=manage`, { headers }).then((response) => response.json());
    expect(await system()).toMatchObject({ shutdownEnabled: true, shutdownPending: false });
    expect((await fetch(`${origin}/api/shutdown`, { headers })).status).toBe(405);
    expect((await post('shutdown', { ...headers, Cookie: '' })).status).toBe(401);
    expect((await post('shutdown', { ...headers, Origin: 'https://unrelated.test' })).status).toBe(403);
    writeFileSync(updateTrigger, '');
    expect((await post('shutdown')).status).toBe(409);
    expect(existsSync(shutdownTrigger)).toBe(false);
    rmSync(updateTrigger);
    expect((await post('shutdown')).status).toBe(202);
    expect(existsSync(shutdownTrigger)).toBe(true);
    expect(await system()).toMatchObject({ shutdownPending: true });
    expect((await post('shutdown')).status).toBe(409);
    expect((await post('restart')).status).toBe(409);
    expect((await post('update')).status).toBe(409);
    expect(existsSync(updateTrigger)).toBe(false);
    rmSync(shutdownTrigger);
    expect(await system()).toMatchObject({ shutdownPending: false });
    expect((await post('restart')).status).toBe(202);
    expect((await post('shutdown')).status).toBe(409);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  }
});
