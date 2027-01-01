import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import {
  defaultScreenSaver, isScreenSaverPhotoId, isScreenSaverSettings, maxScreenSaverPhotoBytes,
  maxScreenSaverPhotos, missingBoardPreset, screenSaverEndpoint, screenSaverPhotoSizesEndpoint,
} from '../src/domain/screenSaver.ts';
import type { DashboardConfiguration, LayoutSnapshot } from '../src/domain/dashboard.ts';
import { jpegAspectRatio } from '../src/domain/photo-orientation.ts';
import { onThisDevice, sameDaylightOrigin } from './device-access.ts';

const maxUploadBytes = maxScreenSaverPhotos * maxScreenSaverPhotoBytes + 64 * 1024;

export function handlesScreenSaver(path?: string) {
  return path === screenSaverEndpoint || path?.startsWith(screenSaverEndpoint + '/');
}

async function readForm(request: IncomingMessage, contentType: string) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxUploadBytes) {
      request.resume();
      return null;
    }
    chunks.push(chunk);
  }
  return new Response(Buffer.concat(chunks, size), { headers: { 'Content-Type': contentType } }).formData();
}

export function openScreenSaver(database: DatabaseSync, snapshot: () => LayoutSnapshot,
  update: (configuration: DashboardConfiguration, revision: number) => boolean,
  unlocked: (request: IncomingMessage) => boolean, requiresPin: boolean) {
  database.exec('CREATE TABLE IF NOT EXISTS screen_saver_photos (id TEXT PRIMARY KEY, jpeg BLOB NOT NULL)');
  const readPhoto = database.prepare('SELECT jpeg FROM screen_saver_photos WHERE id = ?');
  const readPhotoHeader = database.prepare('SELECT substr(jpeg, 1, 65536) AS header FROM screen_saver_photos WHERE id = ?');
  let photoSizes: { library: string; aspectRatios: Record<string, number> } | undefined;
  const addPhoto = database.prepare('INSERT INTO screen_saver_photos VALUES (?, ?)');
  const removePhoto = database.prepare('DELETE FROM screen_saver_photos WHERE id = ?');

  function settingsSnapshot() {
    const { configuration, revision } = snapshot();
    return {
      settings: configuration.screenSaver ?? defaultScreenSaver,
      board: configuration.moduleSettings.letterBoard,
      preferences: configuration.regionalPreferences,
      revision,
    };
  }

  return async function handleScreenSaver(request: IncomingMessage, response: ServerResponse, path: string) {
    function send(status: number, body: unknown) {
      return response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        .end(JSON.stringify(body));
    }

    const local = onThisDevice(request);
    if (request.method === 'GET') {
      if (!local && !unlocked(request)) return send(401, { error: 'Unlock Daylight to continue.' });
      if (path === screenSaverEndpoint) return send(200, settingsSnapshot());
      if (path === screenSaverPhotoSizesEndpoint) {
        const { settings: { photoIds } } = settingsSnapshot();
        const library = photoIds.join(',');
        if (photoSizes?.library !== library) {
          const aspectRatios = Object.fromEntries(photoIds.flatMap((id) => {
            const header = readPhotoHeader.get(id)?.header;
            const ratio = header instanceof Uint8Array ? jpegAspectRatio(header) : undefined;
            return ratio ? [[id, ratio] as const] : [];
          }));
          photoSizes = { library, aspectRatios };
        }
        return send(200, { aspectRatios: photoSizes.aspectRatios });
      }
      const id = path.slice(screenSaverEndpoint.length + 1);
      const photo = isScreenSaverPhotoId(id) ? readPhoto.get(id)?.jpeg : undefined;
      if (!(photo instanceof Uint8Array)) return send(404, { error: 'Photo unavailable.' });
      return response.writeHead(200, {
        'Content-Type': 'image/jpeg', 'Content-Length': photo.byteLength,
        'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      }).end(photo);
    }

    const applying = request.method === 'PUT';
    if ((!applying && request.method !== 'POST') || path !== screenSaverEndpoint) {
      response.setHeader('Allow', path === screenSaverEndpoint ? 'GET, POST, PUT' : 'GET');
      return send(405, { error: 'Method unavailable.' });
    }
    if (!sameDaylightOrigin(request)) return send(403, { error: 'Open settings from the same Daylight address.' });
    if (requiresPin ? !unlocked(request) : !local) return send(401, { error: 'Unlock Daylight to continue.' });
    const contentType = request.headers['content-type'];
    if (!contentType?.startsWith('multipart/form-data;')) return send(415, { error: 'Expected screen saver settings and photos.' });

    let settings: unknown;
    let revision: number | undefined;
    let entries: (string | File)[];
    try {
      if (Number(request.headers['content-length']) > maxUploadBytes) return send(413, { error: 'Photo upload is too large.' });
      const form = await readForm(request, contentType);
      if (!form) return send(413, { error: 'Photo upload is too large.' });
      if (applying) {
        const raw = form.get('settings');
        settings = typeof raw === 'string' ? JSON.parse(raw) : null;
        const submittedRevision = form.get('revision');
        revision = typeof submittedRevision === 'string' && /^\d+$/.test(submittedRevision) ? Number(submittedRevision) : undefined;
      }
      entries = form.getAll('photo');
    } catch {
      return send(400, { error: 'Invalid screen saver request.' });
    }
    if (applying && (!Number.isSafeInteger(revision) || !settings || typeof settings !== 'object')) {
      return send(400, { error: 'Invalid screen saver settings.' });
    }
    if (entries.length > maxScreenSaverPhotos || (!applying && !entries.length)) {
      return send(400, { error: `Choose between 1 and ${maxScreenSaverPhotos} photos to upload.` });
    }

    const uploads = new Map<string, Uint8Array>();
    const photoIds: string[] = [];
    for (const entry of entries) {
      if (typeof entry === 'string') {
        if (!applying) return send(400, { error: 'Choose new photos to upload.' });
        photoIds.push(entry);
        continue;
      }
      if (entry.type !== 'image/jpeg' || entry.size > maxScreenSaverPhotoBytes || entry.size < 5) {
        return send(400, { error: 'Each photo must be a JPEG under 1 MB.' });
      }
      const bytes = new Uint8Array(await entry.arrayBuffer());
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff
        || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) {
        return send(400, { error: 'A photo could not be read as a JPEG.' });
      }
      const id = randomBytes(16).toString('hex');
      uploads.set(id, bytes);
      photoIds.push(id);
    }
    const { enabled, delayMinutes, style, boardSource, protection, showClock, shufflePhotos, showNotifications, notificationSeconds, triviaTopics } = (settings ?? {}) as Record<string, unknown>;
    const replacement = applying ? { enabled, delayMinutes, style, photoIds, boardSource, protection, showClock, shufflePhotos, showNotifications, notificationSeconds, triviaTopics } : undefined;
    if (replacement && !isScreenSaverSettings(replacement)) return send(400, { error: 'Invalid screen saver settings.' });

    database.exec('BEGIN IMMEDIATE');
    try {
      const current = snapshot();
      const previous = current.configuration.screenSaver ?? defaultScreenSaver;
      const previousIds = previous.photoIds;
      if (applying && revision !== current.revision) {
        return send(409, { error: 'Settings changed on another screen. Review your choices and apply again.', latest: settingsSnapshot() });
      }
      if (applying && photoIds.some((id) => !uploads.has(id) && !previousIds.includes(id))) {
        return send(400, { error: 'A saved photo is no longer available.' });
      }
      const updatedSettings = replacement
        ? {
            ...replacement,
            protection: replacement.protection ?? previous.protection,
            boardSource: replacement.boardSource ?? previous.boardSource,
            triviaTopics: replacement.triviaTopics ?? previous.triviaTopics,
            showNotifications: replacement.showNotifications ?? previous.showNotifications,
            notificationSeconds: replacement.notificationSeconds ?? previous.notificationSeconds,
            showClock: replacement.showClock ?? previous.showClock,
            shufflePhotos: replacement.shufflePhotos ?? previous.shufflePhotos,
          }
        : { ...previous, photoIds: [...previousIds, ...photoIds] };
      if (missingBoardPreset(current.configuration.moduleSettings.letterBoard, updatedSettings.boardSource)) {
        return send(400, { error: 'Choose an available Letter Board preset.' });
      }
      if (updatedSettings.photoIds.length > maxScreenSaverPhotos) {
        return send(409, { error: 'The photo library is full. Remove photos and tap Apply to make room.', latest: settingsSnapshot() });
      }
      for (const [id, bytes] of uploads) addPhoto.run(id, bytes);
      for (const id of previousIds) {
        if (!updatedSettings.photoIds.includes(id)) removePhoto.run(id);
      }
      if (!update({ ...current.configuration, screenSaver: updatedSettings }, current.revision)) {
        throw new Error('Screen saver revision changed during save.');
      }
      database.exec('COMMIT');
    } finally {
      if (database.isTransaction) database.exec('ROLLBACK');
    }
    return send(applying ? 200 : 201, settingsSnapshot());
  };
}
