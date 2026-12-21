import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { openWallAudio } from './wallAudio.ts';
import { openKioskRoute } from './kiosk.ts';

it('switches the launched browser in both directions and restricts who can switch it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'daylight-kiosk-'));
  const health = { check: vi.fn(() => false), report: vi.fn(() => true) };
  const audio = openWallAudio(request => request.headers.cookie === 'admin=test');
  const kiosk = openKioskRoute(request => request.headers.cookie === 'admin=test', undefined, health, audio.take);
  const server = createServer((request, response) => {
    if (request.url?.startsWith('/api/wall-audio?')) return void audio.handle(request, response);
    kiosk(request, response);
  }).listen(0, '127.0.0.1');
  let launcher: ReturnType<typeof spawn> | undefined;
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
    const origin = `http://127.0.0.1:${address.port}`;
    const endpoint = origin + '/api/kiosk';
    const authorized = { Origin: origin, Cookie: 'admin=test' };
    const change = (mode: string, headers: Record<string, string> = authorized) =>
      fetch(`${endpoint}?mode=${mode}`, { method: 'POST', headers });
    const status = () => fetch(endpoint).then((response) => response.json());

    expect(await status()).toEqual({ switching: false });
    expect((await change('window')).status).toBe(503);
    expect((await change('window', { Origin: origin })).status).toBe(401);
    expect((await change('window', { Origin: 'http://outside.test', Cookie: 'admin=test' })).status).toBe(403);
    expect((await change('window', { ...authorized, 'X-Forwarded-For': '192.168.1.10' })).status).toBe(403);
    expect((await change('window', { ...authorized, 'X-Daylight-Launcher': '1' })).status).toBe(403);
    expect((await change('invalid')).status).toBe(400);

    const report = (headers: Record<string, string>) => fetch(endpoint + '?wall=ready&view=wall', { method: 'POST', headers });
    expect((await report({ Origin: 'http://outside.test' })).status).toBe(403);
    expect((await report({ Origin: origin, 'X-Forwarded-For': '192.168.1.10' })).status).toBe(403);
    expect((await report({ Origin: origin })).status).toBe(204);
    expect(health.report).toHaveBeenCalledOnce();

    const log = join(dir, 'chromium.log');
    writeFileSync(log, '');
    writeFileSync(join(dir, 'flock'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    writeFileSync(join(dir, 'sleep'), '#!/bin/sh\n/bin/sleep 0.1\n', { mode: 0o755 });
    writeFileSync(join(dir, 'chromium'), `#!/bin/bash
trap 'exit 0' HUP TERM
printf '%s\\n' "$*" >> "$TEST_CHROMIUM_LOG"
while :; do /bin/sleep 0.05; done
`, { mode: 0o755 });
    writeFileSync(join(dir, 'wpctl'), `#!/bin/sh
case "$1" in
  set-volume) echo "$3" > "$TEST_CHROMIUM_LOG.level" ;;
  get-volume) echo "Volume: 0.37 [MUTED]" ;;
esac
`, { mode: 0o755 });
    writeFileSync(join(dir, 'bluetoothctl'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const script = readFileSync('deploy/daylight-kiosk', 'utf8').replace('http://127.0.0.1:4173', origin)
      .replace('/opt/daylight/node/bin/node /opt/daylight/app/server/audioDesktop.mjs', `"${process.execPath}" server/audioDesktop.ts`);
    launcher = spawn('bash', ['-c', script], {
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, XDG_CONFIG_HOME: dir, TEST_CHROMIUM_LOG: log },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    async function checkLaunch(mode: 'kiosk' | 'window', count: number) {
      await vi.waitFor(async () => {
        const launches = readFileSync(log, 'utf8').trim().split('\n').filter(Boolean);
        expect(launches).toHaveLength(count);
        expect(launches.at(-1)?.includes('--kiosk')).toBe(mode === 'kiosk');
        expect(await status()).toEqual({ mode, switching: false });
      }, { timeout: 2000 });
    }

    await checkLaunch('kiosk', 1);
    const adjust = (command: string, headers: Record<string, string> = authorized) =>
      fetch(origin + '/api/wall-audio?command=' + encodeURIComponent(command), { method: 'POST', headers });
    expect((await adjust('read', { Origin: origin })).status).toBe(401);
    expect((await adjust('mute', { ...authorized, Origin: 'http://other.test' })).status).toBe(403);
    expect((await adjust('volume=101')).status).toBe(400);
    expect(await (await adjust('volume=37')).json()).toEqual({ audio: { volume: 37, muted: true } });
    expect(readFileSync(log + '.level', 'utf8').trim()).toBe('37%');
    await checkLaunch('kiosk', 1);
    expect((await change('window')).status).toBe(202);
    await checkLaunch('window', 2);
    expect((await change('kiosk')).status).toBe(202);
    await checkLaunch('kiosk', 3);
    expect(health.check).toHaveBeenCalledWith(expect.any(Number), true, false);
    health.check.mockReturnValueOnce(true);
    await checkLaunch('kiosk', 4);
    const launches = readFileSync(log, 'utf8').trim().split('\n');
    expect(launches.every((launch) => launch.includes(`--user-data-dir=${dir}/daylight/chromium`))).toBe(true);
  } finally {
    if (launcher && launcher.exitCode === null && launcher.signalCode === null) {
      const exited = once(launcher, 'exit');
      launcher.kill();
      await exited;
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  }
});
