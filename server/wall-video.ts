import type { IncomingMessage, ServerResponse } from 'node:http';
import { youtubeVideoId } from '../src/domain/youtube.ts';
import { onThisDevice, sameDaylightOrigin } from './device-access.ts';

export function openWallVideoRoute(unlocked: (request: IncomingMessage) => boolean) {
  const walls = new Set<ServerResponse>();

  return async (request: IncomingMessage, response: ServerResponse) => {
    const send = (status: number, value: unknown) => response.writeHead(status, {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store',
    }).end(JSON.stringify(value));

    if (request.method === 'GET') {
      if (!onThisDevice(request) || !request.headers.accept?.includes('text/event-stream')) {
        return send(403, { error: 'The video receiver is available on the Pi wall only.' });
      }
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      response.write(': connected\n\n');
      walls.add(response);
      const heartbeat = setInterval(() => response.write(': heartbeat\n\n'), 20_000);
      response.once('close', () => {
        clearInterval(heartbeat);
        walls.delete(response);
      });
      return;
    }
    if (request.method !== 'POST') return send(405, { error: 'Method unavailable.' });
    if (!sameDaylightOrigin(request)) return send(403, { error: 'Open the phone console from the same Daylight address.' });
    if (!unlocked(request)) return send(401, { error: 'Unlock Daylight to send a video.' });

    let body = '';
    let link: unknown;
    try {
      for await (const chunk of request.setEncoding('utf8').iterator({ destroyOnReturn: false })) {
        body += chunk;
        if (body.length > 4096) {
          request.resume();
          return send(413, { error: 'The video link is too long.' });
        }
      }
      link = JSON.parse(body)?.url;
    } catch {
      return send(400, { error: 'Invalid video request.' });
    }
    const id = typeof link === 'string' ? youtubeVideoId(link) : undefined;
    if (!id) return send(400, { error: 'Paste a YouTube video link.' });

    const wall = [...walls].at(-1);
    if (!wall || wall.destroyed || wall.writableEnded) {
      return send(503, { error: 'Open Daylight on the Pi wall and try again.' });
    }
    wall.write(`data: ${id}\n\n`);
    return send(202, { accepted: true });
  };
}
