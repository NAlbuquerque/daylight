import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `${command} failed`);
}

const temporary = await mkdtemp(join(tmpdir(), 'daylight-release-'));
let server;
try {
  const archive = process.argv[2] ? resolve(process.argv[2]) : join(temporary, 'daylight.tar.gz');
  if (!process.argv[2]) run('sh', ['scripts/package-pi.sh', archive]);
  const unpacked = join(temporary, 'app');
  await mkdir(unpacked);
  run('tar', ['-xzf', archive, '-C', unpacked]);
  server = spawn(process.execPath, ['server/start.ts'], {
    cwd: unpacked,
    env: {
      ...process.env,
      HOMECALENDAR_HOST: '127.0.0.1',
      HOMECALENDAR_PORT: '0',
      HOMECALENDAR_DATA_DIR: join(temporary, 'state'),
      HOMECALENDAR_PIN: '',
      HOMECALENDAR_ICLOUD_ACCOUNT: '',
      HOMECALENDAR_ICLOUD_APP_PASSWORD: '',
      HOMECALENDAR_ICLOUD_CALENDARS: '',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const lines = createInterface({ input: server.stdout });
  const [message] = await once(lines, 'line', { signal: AbortSignal.timeout(5000) });
  const port = /Daylight is listening on 127\.0\.0\.1:(\d+)$/.exec(message)?.[1];
  assert.ok(port, `Unexpected startup message: ${message}`);
  const base = `http://127.0.0.1:${port}`;
  const wall = await fetch(`${base}/?view=wall`, { signal: AbortSignal.timeout(5000) });
  assert.equal(wall.status, 200);
  const html = await wall.text();
  assert.match(html, /<title>Daylight<\/title>/);
  const asset = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
  assert.ok(asset, 'Wall view should reference a packaged script');
  const script = await fetch(`${base}${asset}`, { signal: AbortSignal.timeout(5000) });
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type') ?? '', /javascript/);
  await script.body?.cancel();

  const layout = await fetch(`${base}/api/layout`, { signal: AbortSignal.timeout(5000) });
  assert.equal(layout.status, 200);
  const snapshot = await layout.json();
  assert.equal(snapshot.revision, 0);
  assert.ok(snapshot.configuration.modules.some((module) => module.id === 'clock'));
  assert.equal(snapshot.configuration.moduleSettings.agenda.eventLimit, 3);
  const calendars = await fetch(`${base}/api/calendars`, { signal: AbortSignal.timeout(5000) });
  assert.equal(calendars.status, 200);
  assert.deepEqual(await calendars.json(), { calendars: [], data: { status: 'demo' } });
  console.log('Pi archive verified: wall view, browser bundle, SQLite layout API, and calendar API.');
} finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
  await rm(temporary, { recursive: true, force: true });
}
