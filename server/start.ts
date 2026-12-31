import { blockPrivateRequest } from './browser-access.ts';
import { guestWifiEndpoint } from '../src/domain/guestWifi.ts';
import { whiteboardEndpoint } from '../src/domain/whiteboard.ts';
import { onThisDevice } from './device-access.ts';
import { openBriefingRoute } from './briefing.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { openWallHealth } from './wallHealth.ts';
import { handlesPhotos } from './photos.ts';
import { handlesScreenSaver } from './screen-saver.ts';
import { castLog } from './cast-log.ts';
import { openWallVideoRoute } from './wall-video.ts';
import { openAppUpdate } from './app-update.ts';
import { openHomeAssistantRoute } from './home-assistant.ts';
import { openUiConfigRoute } from './ui-config.ts';
import { openSonosRoute } from './sonos.ts';
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { handlesCalendar, openCalendarIntegration } from './calendar/settings.ts';
import { openLayout } from './layout.ts';
import { openWallAudio } from './wallAudio.ts';
import { openKioskRoute } from './kiosk.ts';
import { openWeatherRoute } from './weather.ts';

const host = process.env.HOMECALENDAR_HOST || '127.0.0.1';
const port = Number(process.env.HOMECALENDAR_PORT || '4173');
const pin = process.env.HOMECALENDAR_PIN;
if (!['127.0.0.1', '::1', 'localhost'].includes(host) && !pin) {
  throw new Error('Set HOMECALENDAR_PIN before listening on the home network.');
}
const dist = join(import.meta.dirname, '../dist');
if (!statSync(join(dist, 'index.html'), { throwIfNoEntry: false })?.isFile()) {
  throw new Error('Build Daylight before starting the server.');
}
// Read once at startup. The updater swaps the application directory before restarting us.
const wallScript = /src="(\/assets\/[^"]+\.js)"/.exec(readFileSync(join(dist, 'index.html'), 'utf8'))?.[1];
const layout = openLayout(process.env.HOMECALENDAR_DATA_DIR || '.homecalendar', pin, process.env);
const wallAudio = openWallAudio((request) => pin ? layout.unlocked(request) : onThisDevice(request));
const kiosk = openKioskRoute((request) => !pin || layout.unlocked(request), layout.reportDisplay,
  openWallHealth(layout.activity.logger('system').log), wallAudio.take, layout.remotePlay.heartbeat);
const appUpdate = openAppUpdate(join(import.meta.dirname, '..'), process.env.STATE_DIRECTORY, layout.unlocked, {
  remotePlay: layout.remotePlay.status,
  activity: layout.activity,
  restart: process.env.INVOCATION_ID ? restartService : undefined,
  gamesDirectory: process.platform === 'linux' && process.env.INVOCATION_ID &&
    existsSync('/etc/systemd/system/multi-user.target.wants/daylight-games.path')
    ? process.env.RUNTIME_DIRECTORY : undefined,
  inspectGames: async () => {
    const { stdout } = await promisify(execFile)('/usr/local/sbin/daylight-games', ['--status'], { timeout: 3000 });
    return stdout.trim();
  },
  inspectGamesLibrary: async () => {
    const { stdout } = await promisify(execFile)('/usr/bin/python3',
      ['-I', join(import.meta.dirname, '../deploy/daylight-games'), '--library'], { timeout: 8000 });
    return JSON.parse(stdout);
  },
  rebootDirectory: process.platform === 'linux' && process.env.INVOCATION_ID &&
    existsSync('/etc/systemd/system/multi-user.target.wants/daylight-reboot.path')
    ? process.env.RUNTIME_DIRECTORY : undefined,
  shutdownDirectory: process.platform === 'linux' && process.env.INVOCATION_ID &&
    existsSync('/etc/systemd/system/multi-user.target.wants/daylight-shutdown.path')
    ? process.env.RUNTIME_DIRECTORY : undefined,
});
const calendar = openCalendarIntegration(process.env, layout);
const sonos = openSonosRoute(process.env, layout.activity, layout.musicSettings);
const homeAssistant = openHomeAssistantRoute(process.env, fetch, layout.deliveries);
const uiConfig = openUiConfigRoute(process.env, undefined, layout.unlocked, layout.musicSettings);
const wallVideo = openWallVideoRoute(layout.unlocked, fetch, layout.cast, undefined,
  castLog((message) => layout.activity.logger('system').log('warning', message)));
const briefing = openBriefingRoute(process.env);
const weather = openWeatherRoute(process.env, fetch, layout.activity);
const assetPattern = /^\/assets\/[a-zA-Z0-9_.-]+\.(?:js|css|woff2?|png|jpg|webp|svg|mp3)$/;
const assetTypes: Record<string, string> = {
  '.webmanifest': 'application/manifest+json',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.css': 'text/css', '.js': 'text/javascript', '.woff': 'font/woff', '.woff2': 'font/woff2',
};
const server = createServer((request, response) => {
  if (blockPrivateRequest(request, response, layout.unlocked)) return;
  const path = request.url?.split('?')[0] ?? '/';
  if (path === '/api/remote-play') return void layout.remotePlay.handle(request, response);
  if (path === '/api/update' || path === '/api/restart' || path === '/api/shutdown' || path === '/api/reboot' || path === '/api/games' || path === '/api/games-library' || path === '/api/games-artwork' || path === '/api/releases' || path === '/api/system') {
    return void appUpdate.handle(request, response);
  }
  if (path === '/api/wall-video') return void wallVideo(request, response);
  if (path === '/api/wall-audio') return void wallAudio.handle(request, response);
  if (path === '/api/kiosk') return void kiosk(request, response);
  if (path === '/api/ui-config') return uiConfig(request, response);
  if (path === '/api/briefing') return void briefing(request, response);
  if (path === '/api/weather') return void weather(request, response);
  if (path === '/api/home-assistant') return void homeAssistant(request, response);
  if (path === '/api/sonos') return void sonos(request, response);
  if (handlesCalendar(path)) return void calendar(request, response);
  if (path === '/api/activity') return layout.handle(request, response, appUpdate.syncUpdateResult);
  if (path === '/api/layout' && wallScript) response.setHeader('X-Daylight-Script', wallScript);
  if (path === guestWifiEndpoint || path === whiteboardEndpoint || handlesPhotos(path) || handlesScreenSaver(path) || path === '/api/layout' || path === '/api/access' || path === '/api/music-settings' || path === '/api/preferences' || path === '/api/orientation') return layout.handle(request, response);
  const consoleAsset = path === '/console.webmanifest' || path === '/console-worker.js';
  if (!['GET', 'HEAD'].includes(request.method ?? '') || (path !== '/' && !consoleAsset && !assetPattern.test(path))) {
    response.writeHead(404).end();
    return;
  }
  const filename = join(dist, path === '/' ? 'index.html' : path);
  const file = statSync(filename, { throwIfNoEntry: false });
  if (!file?.isFile()) {
    response.writeHead(404).end();
    return;
  }
  if (path === '/' || consoleAsset) response.setHeader('Cache-Control', 'no-store');
  response.writeHead(200, {
    'Content-Type': path === '/' ? 'text/html; charset=utf-8' : assetTypes[extname(path)],
    'Content-Length': file.size,
    'X-Content-Type-Options': 'nosniff',
  });
  if (request.method === 'HEAD') response.end();
  else createReadStream(filename).on('error', () => response.destroy()).pipe(response);
});
function restartService() {
  // Let systemd restart this process after responding to the console. Close long-lived camera connections as well.
  server.close(() => process.exit(75));
  setTimeout(() => server.closeAllConnections(), 1500).unref();
}

server.once('close', layout.close);
server.listen(port, host, () => {
  appUpdate.serviceStarted();
  const address = server.address();
  console.log(`Daylight is listening on ${host}:${typeof address === 'object' && address ? address.port : port}`);
});
