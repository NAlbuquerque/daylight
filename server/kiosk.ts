import type { openWallHealth } from './wallHealth.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { onThisDevice, sameDaylightOrigin } from './device-access.ts';

type BrowserMode = 'kiosk' | 'window';
const launcherTimeout = 8000;
const switchTimeout = 12000;

export function openKioskRoute(canSwitch: (request: IncomingMessage) => boolean, reportDisplay?: (params: URLSearchParams) => string,
  health?: ReturnType<typeof openWallHealth>, takeAudio?: () => string, remotePlay?: (report: string | null) => string) {
  let launcher: { mode: BrowserMode; seen: number } | undefined;
  let pending: { mode: BrowserMode; expires: number } | undefined;

  return (request: IncomingMessage, response: ServerResponse) => {
    const send = (status: number, value: unknown) => response.writeHead(status, {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store',
    }).end(JSON.stringify(value));
    if (!onThisDevice(request)) return send(403, { error: 'Open Daylight on the Pi to change kiosk mode.' });

    const now = Date.now();
    if (launcher && now - launcher.seen >= launcherTimeout) {
      launcher = undefined;
      pending = undefined;
    }
    if (pending && pending.expires <= now) pending = undefined;
    if (request.method === 'GET') return send(200, { mode: launcher?.mode, switching: !!pending });
    if (request.method !== 'POST') return send(405, { error: 'Method unavailable.' });

    const params = new URLSearchParams(request.url?.split('?')[1]);
    const mode = params.get('mode');
    if (request.headers['x-daylight-launcher'] === '1') {
      // Only the local desktop launcher reports mode. Browsers send Fetch Metadata or Origin.
      if (request.headers.origin || request.headers['sec-fetch-mode'] || request.headers['sec-fetch-site']) {
        return send(403, { error: 'Launcher access required.' });
      }
      if (mode !== 'kiosk' && mode !== 'window') return send(400, { error: 'Invalid browser mode.' });
      const ps5 = params.get('ps5');
      const command = remotePlay?.(ps5) ?? '';
      const watch = ps5 !== 'running' && params.get('watch') === '1' && mode === 'kiosk' && !pending;
      const restart = health?.check(now, watch, params.get('crashed') === '1');
      launcher = { mode, seen: now };
      if (pending?.mode === mode) pending = undefined;
      const display = params.has('display') && reportDisplay ? ' ' + reportDisplay(params) : '';
      return response.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' })
        .end(command + (restart ? 'restart' : pending?.mode ?? mode) + display + (params.get('audio') === '1' ? takeAudio?.() ?? '' : ''));
    }

    if (!sameDaylightOrigin(request)) return send(403, { error: 'Open settings from the same Daylight address.' });
    if (health && params.has('wall')) {
      if (!health.report(params, now)) return send(400, { error: 'Invalid wall report.' });
      return response.writeHead(204).end();
    }
    if (!canSwitch(request)) return send(401, { error: 'Unlock Daylight to change kiosk mode.' });
    if (mode !== 'kiosk' && mode !== 'window') return send(400, { error: 'Invalid browser mode.' });
    if (!launcher) return send(503, { error: 'The kiosk launcher is unavailable.' });
    if (pending) {
      if (pending.mode !== mode) return send(409, { error: 'The browser is already changing modes.' });
      return send(202, { switching: true });
    }
    if (launcher.mode === mode) return send(200, { switching: false });
    pending = { mode, expires: now + switchTimeout };
    return send(202, { switching: true });
  };
}
