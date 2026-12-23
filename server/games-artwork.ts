import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';

type Artwork = { path: string; device: number };
const maxBytes = 2 * 1024 * 1024;

function mime(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
}

export function createGamesArtwork() {
  let paths = new Map<string, Artwork>();
  let expires = 0;
  function catalog(raw: Record<string, unknown>) {
    const next = new Map<string, Artwork>();
    function image(value: unknown) {
      if (!value || typeof value !== 'object') return;
      const { path, device } = value as Partial<Artwork>;
      if (typeof path !== 'string' || !path.startsWith('/') || typeof device !== 'number' ||
          !Number.isSafeInteger(device)) return;
      const id = createHash('sha256').update(String(device) + '\0' + path).digest('hex').slice(0, 32);
      next.set(id, { path, device });
      return '/api/games-artwork?id=' + id;
    }
    function list(value: unknown, limit: number) {
      if (!Array.isArray(value)) return undefined;
      return value.slice(0, limit).flatMap((item: unknown) => {
        if (!item || typeof item !== 'object') return [];
        const { id, name, system, games, artwork } = item as Record<string, unknown>;
        if (typeof id !== 'string' || typeof name !== 'string') return [];
        return [{
          id: id.slice(0, 80), name: name.slice(0, 160), image: image(artwork),
          ...(typeof system === 'string' ? { system: system.slice(0, 80) } : {}),
          ...(typeof games === 'number' && Number.isSafeInteger(games) && games >= 0 ? { games } : {}),
        }];
      });
    }
    const result = {
      favorites: list(raw.favorites, 120),
      systemList: list(raw.systemList, 512),
      favoriteCount: typeof raw.favoriteCount === 'number' && Number.isSafeInteger(raw.favoriteCount) && raw.favoriteCount >= 0
        ? raw.favoriteCount : undefined,
    };
    paths = next;
    expires = Date.now() + 120_000;
    return result;
  }
  function clear() { paths.clear(); expires = 0; }
  async function serve(id: string, response: ServerResponse) {
    const entry = Date.now() < expires ? paths.get(id) : undefined;
    if (!entry) return response.writeHead(404).end();
    try {
      if (await realpath(entry.path) !== entry.path) return response.writeHead(404).end();
      const file = await open(entry.path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const info = await file.stat();
        if (!info.isFile() || info.dev !== entry.device || info.size <= 0 || info.size > maxBytes) return response.writeHead(404).end();
        const bytes = Buffer.alloc(info.size);
        const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
        const type = mime(bytes);
        if (!type || bytesRead !== bytes.length) return response.writeHead(404).end();
        response.writeHead(200, {
          'Content-Type': type, 'Content-Length': bytes.length, 'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        }).end(bytes);
      } finally { await file.close(); }
    } catch {
      if (!response.headersSent) response.writeHead(404).end();
    }
  }
  return { catalog, clear, serve };
}
