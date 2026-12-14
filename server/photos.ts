import { randomBytes, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { photoBytes, photoLimit, photosEndpoint, type PhotoLibrary } from '../src/domain/photos.ts';
import { onThisDevice, sameDaylightOrigin } from './device-access.ts';
import { jpegAspectRatio } from './photo-orientation.ts';

export function handlesPhotos(path?: string) {
  return path === photosEndpoint || path?.startsWith(photosEndpoint + '/');
}

export function openPhotos(database: DatabaseSync, unlocked: (request: IncomingMessage) => boolean) {
  database.exec('CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, jpeg BLOB NOT NULL, removed INTEGER NOT NULL DEFAULT 0)');
  const list = database.prepare('SELECT id FROM photos WHERE removed = ? ORDER BY rowid');
  const read = database.prepare('SELECT jpeg FROM photos WHERE id = ?');
  const add = database.prepare('INSERT INTO photos (id, jpeg) VALUES (?, ?)');
  const count = database.prepare('SELECT COUNT(*) AS total FROM photos WHERE removed = 0');
  const change = database.prepare('UPDATE photos SET removed = ? WHERE id = ?');
  const uploadKey = randomBytes(18).toString('base64url');

  return async (request: IncomingMessage, response: ServerResponse, path: string) => {
    const id = path.slice(photosEndpoint.length + 1);
    const owner = onThisDevice(request) || unlocked(request);
    const upload = request.method === 'POST' && path === photosEndpoint;
    response.setHeader('Cache-Control', 'no-store');
    if (!owner && !(upload && request.headers['x-upload-key'] === uploadKey)) return response.writeHead(401).end();
    try {
      if (request.method === 'GET') {
        if (path === photosEndpoint) {
          const ids = (removed: number) => list.all(removed).map(row => String(row.id));
          const library: PhotoLibrary = { photos: ids(0), removed: ids(1), uploadKey };
          return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(library));
        }
        const jpeg = read.get(id)?.jpeg;
        if (!(jpeg instanceof Uint8Array)) return response.writeHead(404).end();
        return response.writeHead(200, { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff' }).end(jpeg);
      }
      if (!sameDaylightOrigin(request)) return response.writeHead(403).end();
      if (upload) {
        if (request.headers['content-type'] !== 'image/jpeg') return response.writeHead(415).end();
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of request.iterator({ destroyOnReturn: false })) {
          size += chunk.length;
          if (size > photoBytes) {
            request.resume();
            return response.writeHead(413).end();
          }
          chunks.push(chunk);
        }
        const jpeg = Buffer.concat(chunks);
        if (!jpegAspectRatio(jpeg)) return response.writeHead(415).end();
        if (Number(count.get()?.total) >= photoLimit) return response.writeHead(409).end();
        add.run(randomUUID(), jpeg);
        return response.writeHead(201).end();
      }
      if (id && (request.method === 'DELETE' || request.method === 'PUT')) {
        const result = change.run(request.method === 'DELETE' ? 1 : 0, id);
        return response.writeHead(result.changes ? 204 : 404).end();
      }
      return response.writeHead(405).end();
    } catch {
      return response.writeHead(500).end();
    }
  };
}
