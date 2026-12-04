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

it('queues one verified GitHub update only when the wall browser is unlocked', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'daylight-update-route-'));
  mkdirSync(join(dir, 'deploy'));
  writeFileSync(join(dir, 'deploy/release-version'), 'v0.1.3\n');
  const servicePath = join(dir, 'updater.path');
  writeFileSync(servicePath, '');
  const requestProvider = vi.fn<typeof fetch>(async () => Response.json({
    tag_name: 'v0.1.4', assets: [{ name: 'daylight.tar.gz', digest: 'sha256:' + 'a'.repeat(64) }],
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
      method: 'POST', headers: { Origin: requestOrigin, ...(cookie && { Cookie: cookie }) },
    });
    expect(await (await fetch(endpoint)).json()).toMatchObject({ current: 'v0.1.3', latest: 'v0.1.4', available: true, enabled: true });
    expect((await queue()).status).toBe(401);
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
    expect(await (await fetch(endpoint + '?refresh=1')).json()).toMatchObject({ latest: 'v0.1.5' });
    expect(requestProvider).toHaveBeenLastCalledWith(expect.stringContaining('/latest?refresh='), expect.any(Object));
    expect(await (await fetch(endpoint)).json()).toMatchObject({ latest: 'v0.1.5' });
    expect(requestProvider).toHaveBeenCalledTimes(2);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  }
});
