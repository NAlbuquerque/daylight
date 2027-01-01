import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, readdir, rm, stat } from 'node:fs/promises';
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
  run(process.execPath, ['--check', join(unpacked, 'server/cast-worker.ts')]);
  const audioProbe = spawnSync(process.execPath, [join(unpacked, 'server/audioDesktop.mjs'), 'read'],
    { env: { PATH: temporary }, encoding: 'utf8' });
  assert.equal(audioProbe.status, 0, audioProbe.stderr);
  assert.deepEqual(JSON.parse(audioProbe.stdout), {});
  for (const template of ['app-desc.xml', 'device-desc.xml']) {
    assert.ok((await stat(join(unpacked, 'server/xml', template))).isFile());
  }
  for (const helper of ['DAYLIGHT', 'BATOCERA_AUTO_ROTATE', 'daylight-games', 'daylight-presence', 'daylight-auto-rotate']) {
    const entry = await stat(join(unpacked, 'deploy', helper));
    assert.ok(entry.isFile() && (entry.mode & 0o111), `Expected packaged executable ${helper}`);
  }
  for (const unit of ['daylight-games.path', 'daylight-games.service', 'daylight-shutdown.path', 'daylight-shutdown.service', 'daylight-reboot.path', 'daylight-reboot.service']) {
    assert.ok((await stat(join(unpacked, 'deploy', unit))).isFile(), `Expected packaged ${unit}`);
  }
  server = spawn(process.execPath, ['server/start.ts'], {
    cwd: unpacked,
    env: {
      ...process.env,
      HOMECALENDAR_HOST: '127.0.0.1',
      HOMECALENDAR_PORT: '0',
      HOMECALENDAR_DATA_DIR: join(temporary, 'state'),
      HOMECALENDAR_PIN: '',
      INVOCATION_ID: '',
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
  const wall = await fetch(`${base}/`, { signal: AbortSignal.timeout(5000) });
  assert.equal(wall.status, 200);
  assert.equal(wall.headers.get('cache-control'), 'no-store');
  const html = await wall.text();
  assert.match(html, /<title>Daylight<\/title>/);
  for (const file of ['horizon.svg', 'horizon-32.png', 'horizon-180.png', 'horizon-192.png']) {
    const path = `/assets/${file}`;
    assert.ok(html.includes(path), `Missing ${path} in the app shell`);
    const icon = await fetch(base + path, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
    assert.equal(icon.status, 200);
    assert.equal(icon.headers.get('content-type'), file.endsWith('.svg') ? 'image/svg+xml' : 'image/png');
  }
  // Simulate a phone behind a local reverse proxy, including a stripped party URL.
  const phone = { 'X-Forwarded-For': '192.0.2.10' };
  for (const path of ['/', '/?party=1', '/?view=photos', '/?view=wall', '/?view=unknown', '/?view=upload&view=photos']) {
    const denied = await fetch(base + path, { headers: phone });
    assert.equal(denied.status, 403, path);
    assert.equal(denied.headers.get('cache-control'), 'no-store');
    const body = await denied.text();
    assert.match(body, /Scan the QR code/);
    assert.doesNotMatch(body, /<script/i);
  }
  for (const view of ['upload', 'album', 'manage', 'edit', 'video']) {
    const allowed = await fetch(base + '/?view=' + view, { headers: phone });
    assert.equal(allowed.status, 200, view);
    assert.equal(await allowed.text(), html);
  }
  for (const path of ['layout', 'layout?view=upload', 'access?view=manage', 'calendars', 'home-assistant',
    'briefing', 'weather', 'photos', 'guest-wifi', 'sonos', 'ui-config', 'activity', 'system', 'wall-video']) {
    const denied = await fetch(base + '/api/' + path, { headers: phone });
    assert.equal(denied.status, 401, path);
    assert.equal(denied.headers.get('cache-control'), 'no-store');
  }
  assert.equal((await fetch(base + '/api/access', { headers: phone })).status, 200);
  const manifest = await fetch(base + '/console.webmanifest');
  assert.equal(manifest.headers.get('content-type'), 'application/manifest+json');
  const app = await manifest.json();
  assert.equal(app.start_url, '/?view=manage');
  assert.equal(app.display, 'standalone');
  for (const size of [192, 512]) {
    const icon = app.icons.find((entry) => entry.sizes === `${size}x${size}`);
    const png = await fetch(base + icon.src);
    assert.equal(png.headers.get('content-type'), 'image/png');
    const bytes = Buffer.from(await png.arrayBuffer());
    assert.equal(bytes.readUInt32BE(16), size);
    assert.equal(bytes.readUInt32BE(20), size);
  }
  const worker = await fetch(base + '/console-worker.js');
  assert.equal(worker.headers.get('content-type'), 'text/javascript');
  assert.equal(worker.headers.get('cache-control'), 'no-store');
  assert.match(html, /<svg[^>]*>[\s\S]*?id="daylight-landscape"/, 'Wall splash should include the inline logo');
  const asset = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
  assert.ok(asset, 'Wall view should reference a packaged script');
  const script = await fetch(`${base}${asset}`, { signal: AbortSignal.timeout(5000) });
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type') ?? '', /javascript/);
  await script.body?.cancel();

  const assets = await readdir(join(unpacked, 'dist', 'assets'));
  const crowd = assets.find((name) => /^crowd-[\w-]+\.mp3$/.test(name));
  assert.ok(crowd, 'Expected a bundled boxing crowd recording');
  const audio = await fetch(`${base}/assets/${crowd}`, { signal: AbortSignal.timeout(5000) });
  assert.equal(audio.status, 200);
  assert.equal(audio.headers.get('content-type'), 'audio/mpeg');
  assert.equal(Buffer.from(await audio.arrayBuffer()).subarray(0, 3).toString(), 'ID3');
  const css = (await Promise.all(assets.filter((name) => name.endsWith('.css')).map(async (name) => {
    const response = await fetch(`${base}/assets/${name}`, { signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, 200);
    return await response.text();
  }))).join('\n');
  for (const name of ['PhoneConsole', 'VideoRemote']) {
    const entry = assets.find((asset) => asset.startsWith(`${name}-`) && asset.endsWith('.js'));
    assert.ok(entry, `Expected a bundled ${name} view`);
    const script = await fetch(`${base}/assets/${entry}`, { signal: AbortSignal.timeout(5000) });
    assert.equal(script.status, 200);
    await script.body?.cancel();
  }

  for (const [name, weight] of [['nunito', 700], ['kalam', 700], ['amatic-sc', 400], ['courier-prime', 400]]) {
    assert.ok((await stat(join(unpacked, 'licenses', name + '-LICENSE'))).size > 0, `Expected bundled ${name} license`);
    const path = new RegExp(`/assets/${name}-latin-${weight}-normal-[a-zA-Z0-9_-]+[.]woff2`).exec(css)?.[0];
    assert.ok(path, `Expected bundled ${name} font`);
    const font = await fetch(base + path, { signal: AbortSignal.timeout(5000) });
    assert.equal(font.status, 200);
    assert.equal(font.headers.get('content-type'), 'font/woff2');
    assert.equal(Buffer.from(await font.arrayBuffer()).subarray(0, 4).toString(), 'wOF2');
  }

  for (const name of ['t1-walnut-plinth', 't1-tonearm-base', 't1-tonearm-photo', 't1-tonearm-shadow']) {
    const path = new RegExp(`/assets/${name}-[a-zA-Z0-9_-]+[.]png`).exec(css)?.[0];
    assert.ok(path, `Expected bundled ${name} PNG`);
    const image = await fetch(base + path, { signal: AbortSignal.timeout(5000) });
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.equal(Buffer.from(await image.arrayBuffer()).subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  }

  for (let month = 1; month <= 12; month++) {
    const file = assets.find((name) => name.startsWith(`americana-${month}-`) && name.endsWith('.webp'));
    assert.ok(file, `Expected Americana banner for month ${month}`);
    const image = await fetch(`${base}/assets/${file}`, { signal: AbortSignal.timeout(5000) });
    assert.equal(image.status, 200, file);
    assert.equal(image.headers.get('content-type'), 'image/webp');
    assert.equal(Buffer.from(await image.arrayBuffer()).subarray(8, 12).toString(), 'WEBP');
  }

  const layout = await fetch(`${base}/api/layout`, { signal: AbortSignal.timeout(5000) });
  assert.equal(layout.status, 200);
  assert.equal(layout.headers.get('x-daylight-script'), asset);
  const etag = layout.headers.get('etag');
  assert.ok(etag);
  const unchanged = await fetch(`${base}/api/layout`, {
    headers: { 'If-None-Match': etag }, signal: AbortSignal.timeout(5000),
  });
  assert.equal(unchanged.status, 304);
  assert.equal(unchanged.headers.get('x-daylight-script'), asset);
  const snapshot = await layout.json();
  assert.equal(snapshot.revision, 0);
  assert.ok(snapshot.configuration.modules.some((module) => module.id === 'clock'));
  assert.equal(snapshot.configuration.moduleSettings.agenda.eventLimit, 3);
  const system = await fetch(`${base}/api/system`, { signal: AbortSignal.timeout(5000) });
  assert.equal(system.status, 200);
  const systemInfo = await system.json();
  assert.equal(systemInfo.nodeVersion, process.version);
  assert.equal(systemInfo.restartEnabled, false);
  assert.equal(systemInfo.shutdownEnabled, false);
  assert.equal((await fetch(`${base}/api/system?view=manage`)).status, 401);
  assert.equal((await fetch(`${base}/api/wall-video?view=remote`)).status, 401);
  assert.equal((await fetch(`${base}/api/preferences`)).status, 200);
  const orientation = await fetch(`${base}/api/orientation`, { signal: AbortSignal.timeout(5000) });
  assert.equal(orientation.status, 200);
  assert.deepEqual(await orientation.json(), { revision: 0, issue: 'offline' });
  const calendars = await fetch(`${base}/api/calendars`, { signal: AbortSignal.timeout(5000) });
  assert.equal(calendars.status, 200);
  assert.deepEqual(await calendars.json(), { calendars: [], data: { status: 'demo' } });
  console.log('Pi archive verified: wall view, browser bundle, boxing audio, Letter Board fonts, Sonos graphics, calendar banners, SQLite layout API, calendar API, phone system console, and video remote.');
} finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
  await rm(temporary, { recursive: true, force: true });
}
