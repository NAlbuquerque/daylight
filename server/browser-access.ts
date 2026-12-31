import type { IncomingMessage, ServerResponse } from 'node:http';
import { onThisDevice, localNavigation } from './device-access.ts';
import { photosEndpoint } from '../src/domain/photos.ts';
import { isPhoneLink } from '../src/domain/phoneViews.ts';

const scanPage = `<!doctype html>
<html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Daylight</title>
<style>
  body { margin: 0; min-height: 100svh; display: grid; place-items: center;
    background: #0b1129; color: white; font: 18px/1.5 system-ui, sans-serif; text-align: center }
  main { padding: 24px; max-width: 22rem }
  h1 { font-size: 1.6rem; margin: 16px 0 8px }
  p { color: #cdd6eb; margin: 0 }
</style>
<main><img src="/assets/horizon.svg" alt="Daylight" width="68" height="68">
<h1>Scan the QR code</h1><p>Use your camera to scan the code on the Daylight screen, or reopen the full link you received.</p></main>
</html>`;

// The wall is a local browser, even when the phone has an unlocked console session.
export function blockPrivateRequest(request: IncomingMessage, response: ServerResponse,
  unlocked: (request: IncomingMessage) => boolean) {
  const url = request.url ?? '/';
  const path = url.split('?')[0];
  if (path.startsWith('/api/')) {
    // Only the sign-in route and token-checked guest actions can run before unlock.
    // Match the exact sign-in URL because other URLs can fall through to the layout handler.
    if (url === '/api/access' || onThisDevice(request) || unlocked(request)) return false;
    if (request.method === 'POST' && (path === photosEndpoint || path === photosEndpoint + '/destination'
      || path === photosEndpoint + '/ballot' || path === photosEndpoint + '/vote' || path === photosEndpoint + '/shared'
      || path.startsWith(photosEndpoint + '/shared/'))) return false;
    response.writeHead(401, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ error: 'Unlock Daylight to continue.' }));
    return true;
  }
  if (path !== '/' && path !== '/index.html') return false;
  if (localNavigation(request)) return false;
  if (isPhoneLink(new URL(url, 'http://localhost').searchParams)) return false;
  response.writeHead(403, {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  });
  response.end(request.method === 'HEAD' ? undefined : scanPage);
  return true;
}
