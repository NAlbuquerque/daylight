import { closeSync, existsSync, fstatSync, openSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { createGamesArtwork } from './games-artwork.ts';
import { createReleaseHistory } from './release-history.ts';
import type { ModuleActivity } from './activity.ts';
import { onThisDevice, sameDaylightOrigin } from './device-access.ts';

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
  remotePlay, restart, shutdownDirectory, rebootDirectory, gamesDirectory, inspectGames, inspectGamesLibrary, activity,
}: {
  requestProvider?: typeof fetch; servicePath?: string; statusPath?: string; restart?: () => void; shutdownDirectory?: string; rebootDirectory?: string;
  remotePlay?: () => string;
  gamesDirectory?: string;
  inspectGames?: () => Promise<string>;
  inspectGamesLibrary?: () => Promise<unknown>;
  activity?: Pick<ModuleActivity, 'logger' | 'recordUpdateResult'>;
} = {}) {
  const history = createReleaseHistory(requestProvider);
  const current = read(join(root, 'deploy/release-version'));
  const trigger = stateDirectory && join(stateDirectory, 'update-request');
  let latest: { tag?: string; notes?: string; error?: string; checkedAt: number; expires: number } | undefined;
  let pending: Promise<void> | undefined;
  const startedAt = Math.round(Date.now() - process.uptime() * 1000);
  const restartEnabled = !!restart && !!current && !!stateDirectory;
  const shutdownTrigger = current && shutdownDirectory ? join(shutdownDirectory, 'shutdown-request') : undefined;
  const rebootTrigger = current && rebootDirectory ? join(rebootDirectory, 'reboot-request') : undefined;
  const gamesTrigger = current && gamesDirectory && inspectGames ? join(gamesDirectory, 'games-request') : undefined;
  const gamesPending = () => !!gamesTrigger && existsSync(gamesTrigger);
  const rebootPending = () => gamesPending() || (!!rebootTrigger && existsSync(rebootTrigger));
  let driveRead: Promise<string> | undefined;
  function gamingDrive() {
    if (!gamesTrigger || !inspectGames) return;
    driveRead ??= inspectGames().catch(() => 'error').finally(() => { driveRead = undefined; });
    return driveRead;
  }
  const artwork = createGamesArtwork();
  let libraryRead: ReturnType<typeof scanLibrary> | undefined;
  async function scanLibrary() {
    const value = await inspectGamesLibrary?.();
    if (!value || typeof value !== 'object') { artwork.clear(); return null; }
    const raw = value as Record<string, unknown>;
    const { systems, games, partial } = raw;
    if (typeof systems !== 'number' || typeof games !== 'number' ||
        !Number.isSafeInteger(systems) || !Number.isSafeInteger(games) ||
        systems < 0 || games < systems || typeof partial !== 'boolean') { artwork.clear(); return null; }
    return { systems, games, partial, directPlay: raw.directPlay === true || undefined, ...artwork.catalog(raw) };
  }
  function gamingLibrary() {
    if (!gamesTrigger || !inspectGamesLibrary) return null;
    // Read only when a launcher is visible; simultaneous clients share the scan.
    libraryRead ??= scanLibrary().catch(() => { artwork.clear(); return null; }).finally(() => { libraryRead = undefined; });
    return libraryRead;
  }
  const shutdownPending = () => !!shutdownTrigger && existsSync(shutdownTrigger);
  const logger = activity?.logger('system');
  let restartQueued = false;
  let syncedResult: string | undefined;
  let reportedStall: number | undefined;

  function log(level: 'info' | 'error', message: string) {
    try {
      logger?.log(level, message);
    } catch {
      console.error('Daylight could not record system activity.', message);
    }
  }

  function syncUpdateResult() {
    if (!activity || !trigger || !current) return;
    // The updater finishes its health check after restarting Daylight and leaves the result in its own state directory.
    let file: number;
    try {
      file = openSync(statusPath, 'r');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Daylight could not open the updater status.', error);
      return;
    }
    try {
      const { mtimeNs } = fstatSync(file, { bigint: true });
      const message = readFileSync(file, 'utf8').trim();
      if (fstatSync(file, { bigint: true }).mtimeNs !== mtimeNs) return;
      const failed = message.startsWith('Update failed');
      const skipped = message.startsWith('Update skipped.');
      if (failed || skipped || message === 'Daylight is up to date.' || /^Updated to v\d+\.\d+\.\d+\.$/.test(message)) {
        const key = `${mtimeNs}:${message}`;
        if (key === syncedResult) return;
        activity.recordUpdateResult(key, failed ? 'error' : 'info', message, Number(mtimeNs / 1_000_000n));
        syncedResult = key;
      }
    } catch (error) {
      console.error('Daylight could not record the updater result.', error);
    } finally {
      closeSync(file);
    }
  }

  function serviceStarted() {
    syncUpdateResult();
    if (restartEnabled) log('info', `Daylight service started (${current}).`);
  }

  async function refresh(force: boolean) {
    let tag: string | undefined;
    let notes: string | undefined;
    let error: string | undefined;
    try {
      const url = `${latestUrl}?refresh=${Date.now()}`;
      const response = await requestProvider(url, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Daylight', 'Cache-Control': 'no-cache' },
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) {
        const release = await response.json() as { tag_name?: string; body?: unknown; assets?: { name: string; digest?: string }[] };
        if (release.tag_name && tagPattern.test(release.tag_name) && release.assets?.some(
          ({ name, digest }) => name === 'daylight.tar.gz' && /^sha256:[a-f0-9]{64}$/.test(digest ?? ''),
        )) {
          tag = release.tag_name;
          if (typeof release.body === 'string') notes = release.body.trim() || undefined;
        } else {
          error = 'The latest GitHub release is missing a valid version, archive, or checksum.';
        }
      } else {
        error = `GitHub returned HTTP ${response.status}.`;
      }
    } catch (cause) {
      error = cause instanceof Error && cause.name === 'TimeoutError' ? 'GitHub did not respond within 5 seconds.'
        : cause instanceof SyntaxError ? 'GitHub returned invalid release data.'
        : 'Could not reach GitHub. Check the Pi’s internet connection.';
    }
    if (error && (force || latest?.error !== error)) log('error', `Update check failed. ${error}`);
    const checkedAt = Date.now();
    latest = { tag, notes, error, checkedAt, expires: checkedAt + (tag ? 5 * 60_000 : 45_000) };
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    function send(code: number, value: unknown) {
      response.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(value));
    }
    const [path, query] = request.url?.split('?') ?? [];
    const params = new URLSearchParams(query);
    if (request.method === 'GET' && (path === '/api/system' || path === '/api/games-library' || path === '/api/games-artwork' || path === '/api/update' || path === '/api/releases') &&
        (params.get('view') === 'manage' || !onThisDevice(request)) && !unlocked(request)) {
      return send(401, { error: 'Unlock Daylight to continue.' });
    }
    if (path === '/api/releases') {
      if (request.method !== 'GET') return send(405, { error: 'Method unavailable.' });
      const page = Number(params.get('page') ?? 1);
      if (!Number.isSafeInteger(page) || page < 1) return send(400, { error: 'Invalid release page.' });
      try {
        return send(200, { current: current || undefined, ...await history(page) });
      } catch {
        return send(503, { error: 'Could not load release history from GitHub.' });
      }
    }
    if (path === '/api/games-artwork') {
      if (request.method !== 'GET') return send(405, { error: 'Method unavailable.' });
      return artwork.serve(params.get('id') ?? '', response);
    }
    if (path === '/api/games-library') {
      if (request.method !== 'GET') return send(405, { error: 'Method unavailable.' });
      return send(200, { library: await gamingLibrary() });
    }
    if (path === '/api/system') {
      if (request.method !== 'GET') return send(405, { error: 'Method unavailable.' });
      return send(200, {
        version: current || undefined,
        startedAt,
        restartEnabled,
        remotePlay: remotePlay?.(),
        gamingDrive: await gamingDrive(),
        gamesPending: gamesPending(),
        rebootEnabled: !!rebootTrigger,
        rebootPending: rebootPending(),
        shutdownEnabled: !!shutdownTrigger,
        shutdownPending: shutdownPending(),
        nodeVersion: process.version, platform: process.platform, architecture: process.arch,
        residentBytes: process.memoryUsage.rss(),
      });
    }
    if (path === '/api/restart') {
      if (request.method !== 'POST') return send(405, { error: 'Method unavailable.' });
      if (!sameDaylightOrigin(request)) return send(403, { error: 'Open settings from the same Daylight address.' });
      if (!unlocked(request)) return send(401, { error: 'Unlock Daylight to restart it.' });
      if (!restartEnabled || !restart) return send(503, { error: 'Restart is available on a packaged Pi installation.' });
      if (rebootPending()) return send(409, { error: 'The Raspberry Pi is rebooting.' });
      if (shutdownPending()) return send(409, { error: 'The Raspberry Pi is shutting down.' });
      if (restartQueued || (trigger && existsSync(trigger))) return send(409, { error: 'Daylight is already restarting or updating.' });
      restartQueued = true;
      response.once('finish', () => {
        log('info', 'Daylight service restart requested.');
        restart();
      });
      response.once('close', () => { if (!response.writableFinished) restartQueued = false; });
      return send(202, { startedAt });
    }
    if (path === '/api/shutdown' || path === '/api/reboot' || path === '/api/games') {
      const action = path.slice('/api/'.length);
      const powerTrigger = action === 'games' ? gamesTrigger : action === 'reboot' ? rebootTrigger : shutdownTrigger;
      if (request.method !== 'POST') return send(405, { error: 'Method unavailable.' });
      if (!sameDaylightOrigin(request)) return send(403, { error: 'Open settings from the same Daylight address.' });
      if (!unlocked(request)) return send(401, { error: 'Unlock Daylight to control Raspberry Pi power.' });
      if (!powerTrigger) return send(503, { error: `Run the Pi installer to enable ${action}.` });
      if (action === 'games' && await gamingDrive() !== 'ready') {
        return send(409, { error: 'Connect only the Batocera SSD and try again.' });
      }
      const favorite = params.get('favorite');
      if (favorite !== null) {
        if (action !== 'games' || !/^[a-f0-9]{24}$/.test(favorite) || params.getAll('favorite').length !== 1) {
          return send(400, { error: 'Invalid favorite.' });
        }
        const library = await gamingLibrary();
        if (!library?.directPlay || !library.favorites?.some(game => game.id === favorite)) {
          return send(409, { error: 'Favorite unavailable. Check the drive and direct play setup.' });
        }
      }
      if (rebootPending() || shutdownPending()) return send(409, { error: 'A power request is already pending.' });
      if (restartQueued || (trigger && existsSync(trigger))) return send(409, { error: 'Wait until Daylight finishes restarting or updating.' });
      try {
        writeFileSync(powerTrigger, favorite ?? '', { flag: 'wx', mode: 0o600 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') return send(409, { error: 'A power request is already pending.' });
        log('error', `Could not request Raspberry Pi ${action}.`);
        return send(500, { error: `Could not request ${action}. Check the Daylight service log.` });
      }
      log('info', `Raspberry Pi ${action} requested.`);
      return send(202, { startedAt });
    }

    const enabled = !!trigger && !!current && existsSync(servicePath);
    if (request.method === 'POST') {
      if (!sameDaylightOrigin(request)) return send(403, { error: 'Open settings from the same Daylight address.' });
      if (!unlocked(request)) return send(401, { error: 'Unlock Daylight to install an update.' });
      if (!enabled) return send(503, { error: 'Run the Pi installer to enable updates from Settings.' });
    } else if (request.method !== 'GET') return send(405, { error: 'Method unavailable.' });
    const force = request.method === 'GET' && params.get('refresh') === '1';
    // Progress must remain available during a restart even if GitHub is offline.
    const queued = request.method === 'GET' && !force && enabled
      ? statSync(trigger, { throwIfNoEntry: false }) : undefined;
    if (queued) {
      const elapsedSeconds = Math.max(0, Math.floor((Date.now() - queued.mtimeMs) / 1000));
      const stalled = elapsedSeconds >= 180;
      if (stalled && reportedStall !== queued.mtimeMs) {
        log('error', 'No update result after 3 minutes. Check the daylight-update service log on the Pi.');
        reportedStall = queued.mtimeMs;
      }
      const progress = read(statusPath);
      return send(200, {
        current, enabled, updating: true, available: false, elapsedSeconds, stalled,
        status: /^(Step \d+ of \d+: |Restoring )/.test(progress) ? progress : 'Installing update…',
      });
    }
    if (force || !latest || latest.expires <= Date.now()) {
      await (pending ??= refresh(force).finally(() => { pending = undefined; }));
    }
    const tag = latest?.tag;
    const available = !!tag && isNewerRelease(current, tag);
    if (request.method === 'POST') {
      if (rebootPending()) return send(409, { error: 'The Raspberry Pi is rebooting.' });
      if (shutdownPending()) return send(409, { error: 'The Raspberry Pi is shutting down.' });
      if (restartQueued) return send(409, { error: 'Daylight is restarting. Try again when it is back online.' });
      if (latest?.error) return send(503, { error: latest.error });
      if (!available || !trigger) return send(409, { error: 'No newer verified release is available.' });
      if (existsSync(trigger)) return send(202, { status: 'Installing update…' });
      // Preserve the previous result before the updater can replace the status file.
      syncUpdateResult();
      try {
        writeFileSync(trigger, '', { flag: 'wx', mode: 0o600 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') return send(202, { status: 'Installing update…' });
        log('error', 'Could not queue the Daylight update.');
        return send(500, { error: 'Could not queue the update.' });
      }
      log('info', `Daylight update requested from ${current} to ${tag}.`);
      return send(202, { status: 'Installing update…' });
    }
    const updating = enabled && !!trigger && existsSync(trigger);
    const status = updating ? 'Installing update…' : enabled ? read(statusPath) : '';
    if (!updating) syncUpdateResult();
    return send(200, {
      current: current || undefined, latest: tag, available, enabled, updating, status,
      releaseNotes: available ? latest?.notes : undefined,
      checkedAt: latest?.checkedAt, error: latest?.error,
    });
  }

  return { handle, serviceStarted, syncUpdateResult };
}
