import { wallViews } from '../src/domain/wallHealth.ts';
import type { LogLevel } from '../src/domain/activity.ts';

const failures = {
  render: 'Rendering failed',
  startup: 'Startup failed',
  empty: 'Wall content disappeared',
  exception: 'Unhandled JavaScript error',
};

export function openWallHealth(write: (level: LogLevel, message: string) => void) {
  let lastSeen = 0;
  let lastWarning = -Infinity;
  let view = 'wall';
  let recovering = false;
  let restarts = 0;
  let healthySince = 0;

  function log(level: LogLevel, message: string) {
    try { write(level, message); } catch { console.error('Could not record wall health.', message); }
  }

  function report(params: URLSearchParams, now: number) {
    const status = params.get('wall') ?? '';
    const app = params.get('view') ?? '';
    const detail = params.get('detail') ?? '';
    const reason = status.replace(/-paused$/, '');
    if (!wallViews.has(app) || (detail && !/^(?:TypeError|RangeError|ReferenceError|SyntaxError|Error)(?: [\w-]{1,100}\.js:\d{1,8}:\d{1,8}){0,3}$/.test(detail))) return false;
    if (status === 'ready' || status === 'paused') {
      if (now - lastSeen >= 90_000 || status === 'paused') healthySince = 0;
      lastSeen = now;
      view = app;
      if (status === 'ready') {
        if (recovering) log('info', 'Wall responding again (' + view + ').');
        recovering = false;
        if (!healthySince) healthySince = now;
        if (now - healthySince >= 300_000) restarts = 0;
      }
      return true;
    }
    if (!Object.hasOwn(failures, reason)) return false;
    const warning = reason === 'exception';
    if (warning && now - lastWarning < 30_000) return true;
    if (warning) lastWarning = now;
    else {
      recovering = true;
      healthySince = 0;
      lastSeen = now;
    }
    const action = warning ? '' : status.endsWith('-paused') ? ' Automatic reload paused.' : ' Reopening the dashboard.';
    log(warning ? 'warning' : 'error', failures[reason as keyof typeof failures] + ' (' + app + ').'
      + (detail ? ' ' + detail + '.' : '') + action);
    return true;
  }

  function check(now: number, enabled: boolean, crashed: boolean) {
    if (crashed) {
      log('error', 'Chromium exited unexpectedly (' + view + ').');
      recovering = true;
    }
    if (!enabled || crashed || !lastSeen) {
      lastSeen = now;
      healthySince = 0;
      return false;
    }
    if (now - lastSeen < 90_000 || restarts > 2) return false;
    lastSeen = now;
    healthySince = 0;
    recovering = true;
    restarts++;
    const retry = restarts <= 2;
    log('error', 'No wall response for 90 seconds (' + view + '). '
      + (retry ? 'Restarting Chromium.' : 'Automatic restarts paused.'));
    return retry;
  }

  return { report, check };
}
