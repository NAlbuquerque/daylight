import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { onThisDevice, sameDaylightOrigin } from './device-access.ts';

import type { WallAudio } from '../src/domain/wallAudio.ts';

export function validAudioCommand(command: string) {
  return /^(read|mute|unmute|volume=(100|[1-9]?\d)|connect=([A-F0-9]{2}:){5}[A-F0-9]{2})$/.test(command);
}

// The service runs as a separate user. Hand one job to the desktop launcher
// on its next heartbeat and wait for the actual device state before replying.
export function openWallAudio(authorized: (request: IncomingMessage) => boolean) {
  let pending: {
    id: string; command: string; sent: boolean;
    result: Promise<WallAudio | undefined>; finish: (value?: WallAudio) => void;
  } | undefined;

  function take() {
    if (!pending || pending.sent) return '';
    pending.sent = true;
    return '\n' + pending.id + ' ' + pending.command;
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const send = (status: number, value: unknown) => response.writeHead(status, {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store',
    }).end(JSON.stringify(value));
    const params = new URLSearchParams(request.url?.split('?')[1]);
    if (request.method !== 'POST') return send(405, {});
    if (params.has('result')) {
      if (!onThisDevice(request, 'x-daylight-launcher') || request.headers.origin ||
          request.headers['sec-fetch-mode'] || request.headers['sec-fetch-site']) return send(403, {});
      const job = pending;
      if (!job?.sent || job.id !== params.get('result')) return send(404, {});
      try {
        let body = '';
        request.setEncoding('utf8');
        for await (const chunk of request) {
          body += chunk;
          if (body.length > 32768) return send(413, {});
        }
        job.finish(JSON.parse(body));
        return send(200, {});
      } catch { return send(400, {}); }
    }
    if (!sameDaylightOrigin(request)) return send(403, {});
    if (!authorized(request)) return send(401, {});
    const command = params.get('command') ?? '';
    if (!validAudioCommand(command)) return send(400, {});
    if (pending && (command !== 'read' || pending.command !== 'read')) {
      return send(409, { error: 'The Pi is busy. Try again in a moment.' });
    }
    if (!pending) {
      let resolve!: (value?: WallAudio) => void;
      const promise = new Promise<WallAudio | undefined>((done) => { resolve = done; });
      const timer = setTimeout(() => finish(), command.startsWith('connect=') ? 22000 : 9000);
      function finish(value?: WallAudio) {
        clearTimeout(timer);
        if (pending?.result === promise) pending = undefined;
        resolve(value);
      }
      pending = { id: randomUUID(), command, sent: false, result: promise, finish };
    }
    const state = await pending.result;
    return state ? send(200, state) : send(503, { error: 'No response from the Pi. Check the kiosk launcher and refresh.' });
  }
  return { take, handle };
}
