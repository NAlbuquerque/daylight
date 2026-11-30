import type { IncomingMessage, ServerResponse } from 'node:http';
import { readArrangeHoldMs } from '../src/domain/uiConfig.ts';

export function openUiConfigRoute(arrangeHold: string | undefined) {
  const body = JSON.stringify({ arrangeHoldMs: readArrangeHoldMs(arrangeHold) });
  return (request: IncomingMessage, response: ServerResponse) => {
    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' }).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(body);
  };
}
