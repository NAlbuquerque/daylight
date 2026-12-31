import type { IncomingMessage } from 'node:http';

function localRequest(request: IncomingMessage) {
  const host = request.headers.host ?? '';
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '')
    && /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)
    && (!request.headers.origin || request.headers.origin === `http://${host}`)
    && !request.headers.forwarded && !request.headers['x-forwarded-for'];
}

// Chromium sends Sec-Fetch-Site: none when launched directly by the kiosk.
export function localNavigation(request: IncomingMessage) {
  return localRequest(request) && (!request.headers['sec-fetch-site']
    || ['same-origin', 'none'].includes(request.headers['sec-fetch-site']));
}

export function onThisDevice(request: IncomingMessage, header?: string) {
  return localRequest(request)
    && (!request.headers['sec-fetch-site'] || request.headers['sec-fetch-site'] === 'same-origin')
    && (!header || request.headers[header] === '1');
}

export function sameDaylightOrigin(request: IncomingMessage) {
  const { host, origin, 'sec-fetch-site': site } = request.headers;
  return !!host && (origin === `http://${host}` || origin === `https://${host}`)
    && (!site || site === 'same-origin');
}
