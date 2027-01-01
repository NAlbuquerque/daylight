import { Readable } from 'node:stream';
import { openParty } from './photo-party.ts';
import { randomBytes, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { defaultPartyTheme, isPartyTheme, photoBytes, photosEndpoint, type PhotoLibrary } from '../src/domain/photos.ts';
import { onThisDevice, sameDaylightOrigin } from './device-access.ts';
import { jpegAspectRatio } from '../src/domain/photo-orientation.ts';

export function handlesPhotos(path?: string) {
  return path === photosEndpoint || path?.startsWith(photosEndpoint + '/');
}

export function openPhotos(database: DatabaseSync, unlocked: (request: IncomingMessage) => boolean,
  verifyPin: (request: IncomingMessage, pin: unknown) => number, timeZone: () => string, origin?: string, wallRevision = () => 0) {
  database.exec('CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, jpeg BLOB NOT NULL, removed INTEGER NOT NULL DEFAULT 0)');
  const list = database.prepare('SELECT id FROM photos WHERE removed = ? ORDER BY rowid');
  const read = database.prepare('SELECT jpeg FROM photos WHERE id = ?');
  const add = database.prepare('INSERT INTO photos (id, jpeg) VALUES (?, ?)');
  const change = database.prepare('UPDATE photos SET removed = ? WHERE id = ?');
  const party = openParty(database);
  const purge = database.prepare('DELETE FROM photos WHERE removed = 1 AND (? IS NULL OR id = ?)');
  let removedRevision = randomUUID();
  let revision = randomUUID();
  // Ended albums cannot gain uploads. Removing, restoring or purging photos changes this token.
  const deleteRevision = (id: number) => id + '-' + removedRevision;
  const uploadKey = randomBytes(18).toString('base64url');

  return async (request: IncomingMessage, response: ServerResponse, path: string) => {
    const id = path.slice(photosEndpoint.length + 1);
    const owner = onThisDevice(request) || unlocked(request);
    const upload = request.method === 'POST' && path === photosEndpoint;
    const token = request.headers['x-upload-key'];
    const guest = party.accepts(token);
    const voting = request.method === 'POST' && id === 'vote';
    response.setHeader('Cache-Control', 'no-store');
    try {
      if (id === 'ballot' && request.method === 'POST') {
        if (!sameDaylightOrigin(request)) return response.writeHead(403).end();
        if (!guest) return response.writeHead(401).end();
        if (request.headers['x-ballot-revision'] === revision) return response.writeHead(204).end();
        return response.writeHead(200, { 'Content-Type': 'application/json', 'X-Ballot-Revision': revision })
          .end(JSON.stringify(party.ballot()));
      }
      if (id === 'destination' && request.method === 'POST') {
        if (!sameDaylightOrigin(request)) return response.writeHead(403).end();
        if (!guest && token !== uploadKey) return response.writeHead(401).end();
        const destination = guest ? { theme: party.currentTheme(), sharing: !!party.shared(token) } : { theme: null };
        return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(destination));
      }
      if (request.method === 'POST' && (id === 'shared' || id.startsWith('shared/'))) {
        if (!sameDaylightOrigin(request)) return response.writeHead(403).end();
        const shared = party.shared(request.headers['x-album-key']);
        if (!shared) return response.writeHead(403).end();
        if (id === 'shared') {
          const zone = timeZone();
          const tag = `"${revision}-shared-${shared.id}-${zone}"`;
          response.setHeader('ETag', tag);
          if (request.headers['x-album-revision'] === tag) return response.writeHead(204).end();
          const photos = party.snapshots(shared.id).map(({ id, number, awards }) => ({ id, number, awards }));
          return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ theme: shared.theme, live: shared.live, started: shared.started, timeZone: zone, photos }));
        }
        const jpeg = party.albumPhoto(shared.id, id.slice('shared/'.length));
        if (!(jpeg instanceof Uint8Array)) return response.writeHead(404).end();
        return response.writeHead(200, { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff' }).end(jpeg);
      }
      if (upload && token && token !== uploadKey && !guest) return response.writeHead(401).end();
      if (voting && !guest) return response.writeHead(401).end();
      if (!owner && !voting && !(upload && token)) return response.writeHead(401).end();
      if (request.method === 'GET') {
        if (path === photosEndpoint) {
          const wall = onThisDevice(request);
          const canShare = !wall || unlocked(request);
          const wifiRevision = wall ? wallRevision() : 0;
          const tag = `"${wifiRevision}-${revision}-${wall ? 'wall' : 'console'}-${canShare}"`;
          response.setHeader('ETag', tag);
          if (request.headers['if-none-match'] === tag) return response.writeHead(304).end();
          const ids = (removed: number) => list.all(removed).map(row => String(row.id));
          const library: PhotoLibrary = { photos: ids(0), removed: ids(1), removedRevision, uploadKey };
          const albums = party.albums();
          if (albums.length) library.albums = albums.map(album => {
            if (!canShare) delete album.shareKey;
            else if (!album.live) album.deleteRevision = deleteRevision(album.id);
            return album;
          });
          if (canShare && albums.some(album => album.shareKey)) library.shareOrigin = origin;
          if (wall) library.party = party.wall();
          if (library.party && wifiRevision) library.party.wifiRevision = wifiRevision;
          return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(library));
        }
        const album = /^albums\/(\d+)(\.zip)?$/.exec(id);
        if (id === 'party.zip' || album) {
          const albumId = album ? Number(album[1]) : party.albums()[0]?.id;
          if (!albumId || !Number.isSafeInteger(albumId)) return response.writeHead(404).end();
          const entries = party.snapshots(albumId);
          if (!entries.length) return response.writeHead(404).end();
          if (album && !album[2]) {
            return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(entries));
          }
          response.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="Party.zip"' });
          const stream = Readable.from(party.album(entries), { objectMode: false });
          response.on('close', () => stream.destroy());
          stream.on('error', () => response.destroy()).pipe(response);
          return;
        }
        // Contact sheets must exclude photos removed since the album was opened.
        const item = /^albums\/(\d+)\/([^/]+)$/.exec(id);
        const jpeg = item ? party.albumPhoto(Number(item[1]), item[2]) : read.get(id)?.jpeg;
        if (!(jpeg instanceof Uint8Array)) return response.writeHead(404).end();
        return response.writeHead(200, { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff' }).end(jpeg);
      }
      if (!sameDaylightOrigin(request)) return response.writeHead(403).end();
      const deletion = /^albums\/(\d+)$/.exec(id);
      if (deletion && request.method === 'DELETE') {
        if (!unlocked(request)) return response.writeHead(401).end();
        const albumId = Number(deletion[1]);
        const mode = request.headers['x-album-photos'];
        if (!Number.isSafeInteger(albumId) || (mode !== 'keep' && mode !== 'delete')) return response.writeHead(400).end();
        if (request.headers['x-album-revision'] !== deleteRevision(albumId)) return response.writeHead(409).end();
        const auth = verifyPin(request, request.headers['x-edit-pin']);
        if (auth !== 200) return response.writeHead(auth).end();
        const status = party.deleteAlbum(albumId, mode === 'delete');
        if (status === 204) {
          // SQLite can reuse the deleted album ID. Invalidate outstanding confirmations too.
          removedRevision = randomUUID();
          revision = randomUUID();
        }
        return response.writeHead(status).end();
      }
      const sharing = /^albums\/(\d+)\/sharing$/.exec(id);
      if (sharing && (request.method === 'PUT' || request.method === 'DELETE')) {
        if (!unlocked(request)) return response.writeHead(401).end();
        const albumId = Number(sharing[1]);
        if (!Number.isSafeInteger(albumId) || !party.setSharing(albumId, request.method === 'PUT')) return response.writeHead(404).end();
        revision = randomUUID();
        return response.writeHead(204).end();
      }
      if (id === 'party') {
        if (!onThisDevice(request)) return response.writeHead(403).end();
        if (request.method === 'PUT') {
          const theme = request.headers['x-party-theme'] ?? defaultPartyTheme;
          if (!isPartyTheme(theme)) return response.writeHead(400).end();
          party.start(theme);
        } else if (request.method === 'DELETE') party.end();
        else return response.writeHead(405).end();
        revision = randomUUID();
        return response.writeHead(204).end();
      }
      if (voting) {
        const valid = party.vote(String(request.headers['x-voter']), String(request.headers['x-award']), Number(request.headers['x-entry']));
        if (valid) revision = randomUUID();
        return response.writeHead(valid ? 204 : 400).end();
      }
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
        if (guest && !party.accepts(token)) return response.writeHead(401).end();
        let message = '';
        if (guest) {
          try {
            message = decodeURIComponent(String(request.headers['x-message'] ?? '')).replace(/\s+/g, ' ').trim();
          } catch {
            return response.writeHead(400).end();
          }
          if (message.length > 80) return response.writeHead(400).end();
        }
        const photoId = randomUUID();
        database.exec('BEGIN');
        try {
          add.run(photoId, jpeg);
          if (guest) party.add(photoId, message);
          database.exec('COMMIT');
        } catch (error) {
          if (database.isTransaction) database.exec('ROLLBACK');
          if (error instanceof Error && 'errcode' in error && error.errcode === 13) {
            // SQLITE_FULL can roll back the transaction automatically.
            return response.writeHead(507).end();
          }
          throw error;
        }
        revision = randomUUID();
        return response.writeHead(201).end();
      }
      if (request.method === 'DELETE' && (id === 'removed' || id.startsWith('removed/'))) {
        const target = id === 'removed' ? null : id.slice('removed/'.length);
        // Never empty a different set of photos from the one the user confirmed.
        if (target === null && request.headers['x-removed-revision'] !== removedRevision) {
          return response.writeHead(409).end();
        }
        database.exec('BEGIN IMMEDIATE');
        try {
          party.forgetRemoved(target);
          const result = purge.run(target, target);
          database.exec('COMMIT');
          if (!result.changes) return response.writeHead(404).end();
        } catch (error) {
          if (database.isTransaction) database.exec('ROLLBACK');
          throw error;
        }
        removedRevision = randomUUID();
        revision = randomUUID();
        return response.writeHead(204).end();
      }
      if (id && (request.method === 'DELETE' || request.method === 'PUT')) {
        const result = change.run(request.method === 'DELETE' ? 1 : 0, id);
        if (result.changes) {
          removedRevision = randomUUID();
          revision = randomUUID();
        }
        return response.writeHead(result.changes ? 204 : 404).end();
      }
      return response.writeHead(405).end();
    } catch {
      return response.writeHead(500).end();
    }
  };
}
