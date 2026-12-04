import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { onThisDevice } from './device-access.ts';

const latestUrl = 'https://api.github.com/repos/NAlbuquerque/daylight/releases/latest';
const tagPattern = /^v\d+\.\d+\.\d+$/;
const versionParts = (tag: string) => tag.slice(1).split('.').map(Number);

export function isNewerRelease(current: string, latest: string) {
  if (!tagPattern.test(current) || !tagPattern.test(latest)) return false;
  const installed = versionParts(current);
  const newer = versionParts(latest);
  for (const [index, part] of newer.entries()) {
    if (part !== installed[index]) return part > installed[index];
  }
  return false;
}

function read(path: string) {
  try { return readFileSync(path, 'utf8').trim(); } catch { return ''; }
}

export function openAppUpdate(root: string, stateDirectory: string | undefined, unlocked: (request: IncomingMessage) => boolean, {
  requestProvider = fetch, servicePath = '/etc/systemd/system/daylight-update.path', statusPath = '/var/lib/daylight-updater/status',
} = {}) {
  const current = read(join(root, 'deploy/release-version'));
  const trigger = stateDirectory && join(stateDirectory, 'update-request');
  let latest: { tag?: string; expires: number } | undefined;
  let pending: Promise<void> | undefined;

  async function refresh(force: boolean) {
    let tag: string | undefined;
    try {
      const url = force ? `${latestUrl}?refresh=${Date.now()}` : latestUrl;
      const response = await requestProvider(url, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Daylight', 'Cache-Control': 'no-cache' },
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) {
        const release = await response.json() as { tag_name?: string; assets?: { name: string; digest?: string }[] };
        if (release.tag_name && tagPattern.test(release.tag_name) && release.assets?.some(
          ({ name, digest }) => name === 'daylight.tar.gz' && /^sha256:[a-f0-9]{64}$/.test(digest ?? ''),
        )) tag = release.tag_name;
      }
    } catch { /* Settings can still show the installed version. */ }
    latest = { tag, expires: Date.now() + (tag ? 5 * 60_000 : 45_000) };
  }

  return async (request: IncomingMessage, response: ServerResponse) => {
    function send(code: number, value: unknown) {
      response.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(value));
    }
    const enabled = !!trigger && !!current && existsSync(servicePath) && onThisDevice(request);
    if (request.method === 'POST') {
      if (!enabled || !trigger || request.headers.origin !== `http://${request.headers.host}`) return send(403, { error: 'Updates are available on the Pi wall display.' });
      if (!unlocked(request)) return send(401, { error: 'Unlock Daylight to install an update.' });
    } else if (request.method !== 'GET') return send(405, { error: 'Method unavailable.' });
    const force = request.method === 'GET' && new URLSearchParams(request.url?.split('?')[1]).get('refresh') === '1';
    if (force || !latest || latest.expires <= Date.now()) {
      await (pending ??= refresh(force).finally(() => { pending = undefined; }));
    }
    const tag = latest?.tag;
    const available = !!tag && isNewerRelease(current, tag);
    if (request.method === 'POST') {
      if (!available || !trigger) return send(409, { error: 'No newer verified release is available.' });
      try {
        writeFileSync(trigger, '', { flag: 'wx', mode: 0o600 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') return send(500, { error: 'Could not queue the update.' });
      }
      return send(202, { status: 'Installing update…' });
    }
    const status = enabled && trigger && existsSync(trigger) ? 'Installing update…' : enabled ? read(statusPath) : '';
    return send(200, { current: current || undefined, latest: tag, available, enabled, status, error: tag ? undefined : 'GitHub release information is unavailable.' });
  };
}
