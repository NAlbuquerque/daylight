import { wallViews } from '../domain/wallHealth';

const retryKey = 'daylight.wall-reload';
const retryWindow = 5 * 60_000;

// Keep only bundle locations. Error messages, URLs and component props may contain private data.
function signature(error: unknown) {
  if (!(error instanceof Error)) return '';
  const name = /^(TypeError|RangeError|ReferenceError|SyntaxError|Error)$/.test(error.name) ? error.name : 'Error';
  const frames = Array.from(error.stack?.matchAll(/\/assets\/([\w-]+\.js:\d+:\d+)/g) ?? [], (match) => match[1]);
  return [name, ...frames.slice(0, 3)].join(' ');
}

export function watchWall(root: HTMLElement, reload = () => location.replace('/')) {
  let failed = false;
  let started = false;
  const deadline = Date.now() + 30_000;
  let lastWarning = -Infinity;

  function report(wall: string, error?: unknown) {
    const view = new URLSearchParams(location.search).get('view') || 'wall';
    const params = new URLSearchParams({ wall, view: wallViews.has(view) ? view : 'wall' });
    const detail = signature(error);
    if (detail) params.set('detail', detail);
    void fetch('/api/kiosk?' + params, {
      method: 'POST', keepalive: true, signal: AbortSignal.timeout(5000),
    }).catch(() => { /* Recovery also works while the server restarts. */ });
  }

  function fail(reason: 'render' | 'startup' | 'empty', error?: unknown) {
    if (failed) return;
    failed = true;
    let retry = false;
    try {
      const previous = Number(sessionStorage.getItem(retryKey));
      if (!previous || Date.now() - previous >= retryWindow) {
        sessionStorage.setItem(retryKey, String(Date.now()));
        retry = true;
      }
    } catch { /* Without a durable retry limit, wait for a manual retry. */ }

    const panel = document.createElement('section');
    panel.className = 'wall-recovery';
    panel.setAttribute('role', 'alert');
    const heading = document.createElement('h1');
    heading.textContent = retry ? 'Reopening Daylight…' : 'Daylight couldn’t open';
    const button = document.createElement('button');
    button.className = 'ui-button';
    button.dataset.variant = 'primary';
    button.textContent = 'Open dashboard';
    button.onclick = reload;
    panel.append(heading, button);
    document.body.append(panel);
    if (retry) window.setTimeout(reload, 3000);
    report(retry ? reason : reason + '-paused', error);
  }

  function check() {
    if (failed) return report('paused');
    if (root.querySelector('.wall-app-shell, .party-wall')) {
      started = true;
      report('ready');
    } else if (started || Date.now() >= deadline) {
      fail(started ? 'empty' : 'startup');
    }
  }

  function warn(error: unknown) {
    if (failed || Date.now() - lastWarning < 30_000) return;
    lastWarning = Date.now();
    report('exception', error);
  }
  window.addEventListener('error', (event) => warn(event.error));
  window.addEventListener('unhandledrejection', (event) => warn(event.reason));
  window.setInterval(check, 15_000);
  return fail;
}
