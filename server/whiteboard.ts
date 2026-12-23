import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { boardLimit, isBoard } from '../src/domain/whiteboard.ts';
import { onThisDevice, sameDaylightOrigin } from './device-access.ts';

export function openWhiteboard(database: DatabaseSync, unlocked: (request: IncomingMessage) => boolean) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS whiteboard (id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, board TEXT NOT NULL);
    INSERT OR IGNORE INTO whiteboard VALUES (1, 0, 'null');
  `);
  const select = database.prepare('SELECT revision, board FROM whiteboard WHERE id = 1');
  const update = database.prepare('UPDATE whiteboard SET revision = revision + 1, board = ? WHERE id = 1 AND revision = ?');

  return async (request: IncomingMessage, response: ServerResponse) => {
    response.setHeader('Cache-Control', 'no-store');
    const end = (status: number) => response.writeHead(status).end();
    if (!onThisDevice(request) && !unlocked(request)) return end(401);
    if (request.method === 'GET') {
      const row = select.get()!;
      return response.writeHead(200, { 'Content-Type': 'application/json' })
        .end(`{"revision":${row.revision},"board":${row.board}}`);
    }
    if (request.method !== 'PUT') return end(405);
    if (!sameDaylightOrigin(request)) return end(403);
    if (request.headers['content-type'] !== 'application/json') return end(415);
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > boardLimit) {
          request.resume();
          return end(413);
        }
        chunks.push(chunk);
      }
      const { revision, board } = JSON.parse(Buffer.concat(chunks).toString());
      if (!Number.isSafeInteger(revision) || !isBoard(board)) return end(400);
      return end(update.run(JSON.stringify(board), revision).changes ? 204 : 409);
    } catch (error) {
      return end(error instanceof SyntaxError || error instanceof TypeError ? 400 : 500);
    }
  };
}
