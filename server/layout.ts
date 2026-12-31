import { openGuestWifi } from './guest-wifi.ts';
import { guestWifiEndpoint } from '../src/domain/guestWifi.ts';
import { phoneOrigin } from './phone-origin.ts';
import { openMusicSettings } from './music-settings.ts';
import { whiteboardEndpoint } from '../src/domain/whiteboard.ts';
import { openRemotePlay } from './remotePlay.ts';
import { openDeliveries } from './front-door.ts';
import { castPreferences } from './cast.ts';
import { openWhiteboard } from './whiteboard.ts';
import { handlesPhotos, openPhotos } from './photos.ts';
import { availableBoardSource, defaultScreenSaver, isNotificationDuration } from '../src/domain/screenSaver.ts';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { handlesScreenSaver, openScreenSaver } from './screen-saver.ts';
import { openOrientation } from './orientation.ts';
import { openActivity } from './activity.ts';
import { onThisDevice, sameDaylightOrigin } from './device-access.ts';
import { isWallAppearance, sameWallpaper } from '../src/domain/wallAppearance.ts';
import { openReminders } from './calendar/reminders.ts';
import { DatabaseSync } from 'node:sqlite';
import type { CalendarPreference, FamilyProfile } from '../src/modules/today/settings.ts';
import {
  defaultConfiguration,
  isDashboardConfiguration,
  isRegionalPreferences,
  readDashboardConfiguration,
} from '../src/domain/dashboard.ts';

export function openLayout(dataDirectory: string, pin?: string, env: Record<string, string | undefined> = {}) {
  if (pin && !/^\d{6,}$/.test(pin)) throw new Error('HOMECALENDAR_PIN must contain at least six digits.');
  mkdirSync(dataDirectory, { recursive: true, mode: 0o700 });
  const database = new DatabaseSync(join(dataDirectory, 'layout.sqlite'));
  database.exec('PRAGMA busy_timeout = 3000; CREATE TABLE IF NOT EXISTS layout (id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, configuration TEXT NOT NULL)');
  database.prepare('INSERT OR IGNORE INTO layout VALUES (1, 0, ?)').run(JSON.stringify(defaultConfiguration));
  const select = database.prepare('SELECT revision, configuration FROM layout WHERE id = 1');
  const update = database.prepare('UPDATE layout SET revision = revision + 1, configuration = ? WHERE id = 1 AND revision = ?');
  const pinHash = pin ? createHash('sha256').update(pin).digest() : null;
  database.exec('CREATE TABLE IF NOT EXISTS admin_sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL)');
  const sessionLookup = database.prepare('SELECT 1 FROM admin_sessions WHERE token = ? AND expires > ?');
  const forgetSession = database.prepare('DELETE FROM admin_sessions WHERE token = ?');
  const rememberSession = database.prepare('INSERT INTO admin_sessions VALUES (?, ?)');
  function sessionKey(token: string) {
    return createHash('sha256').update(pinHash ?? '').update(token).digest('hex');
  }
  function session(request: IncomingMessage) {
    return /(?:^|;\s*)daylight_admin=([a-f0-9]{64})(?:;|$)/.exec(request.headers.cookie ?? '')?.[1];
  }
  function unlocked(request: IncomingMessage) {
    const token = session(request);
    return !!token && !!pinHash && !!sessionLookup.get(sessionKey(token), Date.now());
  }
  const music = openMusicSettings(database, env);
  const orientation = openOrientation(database);
  const activity = openActivity(database);
  const failures = new Map<string, { count: number; until: number }>();

  function verifyPin(request: IncomingMessage, pinEntry: unknown) {
    if (!pinHash) return 401;
    const address = request.socket.remoteAddress ?? '';
    const now = Date.now();
    for (const [key, failure] of failures) {
      if (failure.until <= now) failures.delete(key);
    }
    const prior = failures.get(address);
    if (prior && prior.count >= 5) return 429;
    const submitted = createHash('sha256').update(typeof pinEntry === 'string' ? pinEntry : '').digest();
    if (!timingSafeEqual(pinHash, submitted)) {
      failures.set(address, { count: (prior?.count ?? 0) + 1, until: prior?.until ?? now + 60_000 });
      return 401;
    }
    failures.delete(address);
    return 200;
  }

  let cachedLayout: {
    revision: number;
    source: string;
    snapshot: ReturnType<typeof decodeLayout>;
    body: string;
    etag: string;
  } | undefined;

  function decodeLayout(revision: number, source: string) {
    return {
      revision,
      configuration: readDashboardConfiguration(JSON.parse(source)) ?? defaultConfiguration,
      requiresPin: Boolean(pinHash),
    };
  }

  function readLayout() {
    const row = select.get() as { revision: number; configuration: string };
    if (cachedLayout?.revision === row.revision && cachedLayout.source === row.configuration) return cachedLayout;
    const snapshot = decodeLayout(row.revision, row.configuration);
    const body = JSON.stringify(snapshot);
    const etag = '"' + createHash('sha256').update(body).digest('base64url') + '"';
    cachedLayout = { revision: row.revision, source: row.configuration, snapshot, body, etag };
    return cachedLayout;
  }

  function snapshot() {
    return readLayout().snapshot;
  }

  const whiteboard = openWhiteboard(database, unlocked);
  const wifi = openGuestWifi(database);
  const photos = openPhotos(database, unlocked, verifyPin, () => snapshot().configuration.regionalPreferences.timeZone, phoneOrigin(env), wifi.wallRevision);
  const screenSaver = openScreenSaver(database, snapshot,
    (configuration, revision) => !!update.run(JSON.stringify(configuration), revision).changes,
    unlocked, Boolean(pinHash));

  database.exec('CREATE TABLE IF NOT EXISTS calendar_sources (account TEXT PRIMARY KEY, names TEXT NOT NULL)');
  const selectCalendarSources = database.prepare('SELECT names FROM calendar_sources WHERE account = ?');
  const replaceCalendarSources = database.prepare(
    'INSERT INTO calendar_sources VALUES (?, ?) ON CONFLICT(account) DO UPDATE SET names = excluded.names',
  );

  database.exec('CREATE TABLE IF NOT EXISTS calendar_family (account TEXT PRIMARY KEY, profiles TEXT NOT NULL)');
  database.exec('CREATE TABLE IF NOT EXISTS family (id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, profiles TEXT NOT NULL)');
  function initializeFamily(account?: string) {
    // Leave migration pending if the Pi starts without its previous iCloud account.
    if (!account) return;
    database.exec('BEGIN IMMEDIATE');
    try {
      const imported = database.prepare(`
        INSERT OR IGNORE INTO family (id, revision, profiles)
        SELECT 1, 0, profiles FROM calendar_family WHERE account = ?
      `).run(account);
      if (imported.changes) database.prepare('DELETE FROM calendar_family WHERE account = ?').run(account);
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }
  const selectFamily = database.prepare('SELECT revision, profiles FROM family WHERE id = 1');
  function familySnapshot() {
    const row = selectFamily.get();
    return {
      revision: Number(row?.revision ?? 0),
      profiles: row ? JSON.parse(String(row.profiles)) as FamilyProfile[] : [],
    };
  }
  const updateFamily = database.prepare(`
    INSERT INTO family (id, revision, profiles) VALUES (1, 1, ?)
    ON CONFLICT(id) DO UPDATE SET revision = revision + 1, profiles = excluded.profiles
    WHERE revision = ?
  `);
  function saveFamily(profiles: FamilyProfile[], revision: number) {
    if (revision !== 0 && !selectFamily.get()) return false;
    return !!updateFamily.run(JSON.stringify(profiles), revision).changes;
  }

  function calendarSources(account: string): string[] | undefined {
    const row = selectCalendarSources.get(account);
    return row ? JSON.parse(String(row.names)) as string[] : undefined;
  }

  function saveCalendarSettings(account: string, names: string[], preferences: Record<string, CalendarPreference>, revision: number) {
    const current = snapshot();
    if (current.revision !== revision) return false;
    const { configuration } = current;
    const agenda = configuration.moduleSettings.agenda;
    const next = {
      ...configuration,
      moduleSettings: {
        ...configuration.moduleSettings,
        agenda: { ...agenda, calendarPreferences: { ...agenda.calendarPreferences, ...preferences } },
      },
    };
    database.exec('BEGIN IMMEDIATE');
    try {
      if (!update.run(JSON.stringify(next), revision).changes) {
        database.exec('ROLLBACK');
        return false;
      }
      replaceCalendarSources.run(account, JSON.stringify(names));
      database.exec('COMMIT');
      return true;
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }

  async function handle(request: IncomingMessage, response: ServerResponse, syncActivity?: () => void) {
    function send(status: number, body: unknown) {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(body));
    }

    const path = request.url?.split('?')[0] ?? '';
    if (path === whiteboardEndpoint) return whiteboard(request, response);
    if (handlesPhotos(path)) return photos(request, response, path);
    if (handlesScreenSaver(path)) return screenSaver(request, response, path);

    if (path === guestWifiEndpoint) {
      if (request.method === 'POST') {
        const wall = request.headers['x-party-wall'] === '1';
        if (!sameDaylightOrigin(request) || !(wall ? onThisDevice(request) : unlocked(request))) return send(403, {});
        const code = wifi.code(wall);
        return code ? send(200, code) : send(404, {});
      }
      if (!unlocked(request)) return send(401, { error: 'Unlock Daylight to manage Guest Wi-Fi.' });
      if (request.method === 'GET') return send(200, wifi.settings());
    }
    const musicRequest = path === '/api/music-settings';
    const orientationRequest = path === '/api/orientation';
    const activityRequest = request.url === '/api/activity';
    const accessRequest = request.url === '/api/access';
    const preferencesRequest = request.url === '/api/preferences';
    function preferencesSnapshot() {
      const { configuration, revision } = snapshot();
      return { preferences: configuration.regionalPreferences, wallAppearance: configuration.wallAppearance,
        notificationSeconds: configuration.screenSaver?.notificationSeconds, revision };
    }
    function sendActivity() {
      syncActivity?.();
      return send(200, { ...activity.snapshot(), requiresPin: Boolean(pinHash) });
    }
    if (request.method === 'GET') {
      if (accessRequest) return send(200, { configured: !!pinHash, unlocked: unlocked(request) });
      if (!onThisDevice(request) && !unlocked(request)) {
        return send(401, { error: 'Unlock Daylight to continue.' });
      }
      if (musicRequest) return send(200, music.snapshot());
      if (orientationRequest) return send(200, orientation.status());
      if (activityRequest) return sendActivity();
      if (preferencesRequest) return send(200, preferencesSnapshot());
      const { body, etag } = readLayout();
      response.setHeader('ETag', etag);
      response.setHeader('Cache-Control', 'no-store');
      const tags = request.headers['if-none-match']?.split(',').map((tag) => tag.trim().replace(/^W\//, ''));
      if (tags?.some((tag) => tag === etag || tag === '*')) return response.writeHead(304).end();
      return response.writeHead(200, { 'Content-Type': 'application/json' }).end(body);
    }
    if (request.method !== 'PUT') {
      response.setHeader('Allow', 'GET, PUT');
      return send(405, { error: 'Method unavailable.' });
    }
    const origin = request.headers.origin;
    if (!origin || !sameDaylightOrigin(request)) {
      return send(403, { error: 'Open settings from the same Daylight address.' });
    }
    if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
      return send(415, { error: 'Expected a JSON layout.' });
    }
    const address = request.socket.remoteAddress ?? '';
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address);
    const host = new URL(origin).hostname;
    if (!pinHash && (!local || !['localhost', '127.0.0.1', '[::1]'].includes(host))) {
      return send(403, { error: 'Set an edit PIN on the Pi to apply changes over the home network.' });
    }

    let body = '';
    let payload: {
      revision?: unknown; overrides?: unknown; configuration?: unknown; preferences?: unknown; wallAppearance?: unknown; notificationSeconds?: unknown;
      ssid?: unknown; password?: unknown; showOnWall?: unknown;
      pin?: unknown; action?: unknown; id?: unknown; orientation?: unknown; previewId?: unknown;
    };
    try {
      for await (const chunk of request.setEncoding('utf8').iterator({ destroyOnReturn: false })) {
        body += chunk;
        if (body.length > (path === '/api/layout' ? 32_768 : 8192)) {
          request.resume();
          return send(413, { error: 'Layout request is too large.' });
        }
      }
      const parsed: unknown = JSON.parse(body);
      if (!parsed || typeof parsed !== 'object') return send(400, { error: 'Invalid layout request.' });
      payload = parsed;
    } catch {
      return send(400, { error: 'Invalid layout request.' });
    }

    if (path === guestWifiEndpoint) {
      const { code, body } = wifi.apply(payload);
      return send(code, body);
    }
    if (accessRequest && payload.action === 'lock') {
      const token = session(request);
      if (token) forgetSession.run(sessionKey(token));
      response.setHeader('Set-Cookie', 'daylight_admin=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
      return send(200, { unlocked: false });
    }
    if (accessRequest && (payload.action !== 'unlock' || !pinHash)) return send(403, { error: 'Configure an edit PIN to unlock Daylight.' });
    if (pinHash && (accessRequest || !unlocked(request))) {
      if (!accessRequest && typeof payload.pin !== 'string') return send(401, { error: 'Unlock Daylight to continue.' });
      const status = verifyPin(request, payload.pin);
      if (status === 429) return send(status, { error: 'Too many attempts. Try again in one minute.' });
      if (status !== 200) return send(status, { error: 'Incorrect edit PIN.' });
      if (accessRequest) {
        const now = Date.now();
        const priorToken = session(request);
        if (priorToken) forgetSession.run(sessionKey(priorToken));
        const token = randomBytes(32).toString('hex');
        const maxAge = 365 * 24 * 60 * 60;
        database.prepare('DELETE FROM admin_sessions WHERE expires <= ?').run(now);
        rememberSession.run(sessionKey(token), now + maxAge * 1000);
        const secure = origin.startsWith('https:') ? '; Secure' : '';
        response.setHeader('Set-Cookie', `daylight_admin=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`);
        return send(200, { unlocked: true });
      }
    }
    if (musicRequest) {
      if (!onThisDevice(request) && !unlocked(request)) return send(401, { error: 'Unlock Daylight to continue.' });
      const { code, body } = music.apply(payload.revision, payload.overrides);
      if (code === 200) activity.logger('system').log('info', 'Sonos music settings saved.');
      return send(code, body);
    }
    if (orientationRequest) {
      if (!onThisDevice(request) && !unlocked(request)) return send(401, { error: 'Unlock Daylight to continue.' });
      const { code, body } = orientation.change(payload);
      return send(code, body);
    }
    if (activityRequest) {
      if (payload.action === 'clear') activity.clearEvents();
      else if (payload.action === 'dismiss' && typeof payload.id === 'number' && Number.isSafeInteger(payload.id)) {
        activity.dismiss(payload.id);
      } else return send(400, { error: 'Invalid event action.' });
      return sendActivity();
    }

    const { revision } = payload;
    const { configuration: previous, revision: previousRevision } = snapshot();
    let configuration = payload.configuration;
    if (preferencesRequest) {
      const next = { ...previous };
      if (payload.preferences !== undefined) {
        if (!isRegionalPreferences(payload.preferences)) return send(400, { error: 'The regional settings are invalid.' });
        const { locale, timeZone, timeFormat, temperatureUnit } = payload.preferences;
        next.regionalPreferences = { locale, timeZone, timeFormat, temperatureUnit };
      }
      if (payload.wallAppearance !== undefined) {
        if (!onThisDevice(request)) return send(403, { error: 'Change appearance directly on the wall.' });
        if (!isWallAppearance(payload.wallAppearance)) return send(400, { error: 'The wall appearance settings are invalid.' });
        const { theme, accent, textSize, appClock, appTransition, wallpaper } = payload.wallAppearance;
        if (revision === previousRevision && theme !== previous.wallAppearance?.theme && theme !== 'light' && theme !== 'dark') {
          return send(400, { error: 'Choose Light or Dark for the wall theme.' });
        }
        next.wallAppearance = theme || accent || textSize || appClock || appTransition || wallpaper ? { theme, accent, textSize, appClock, appTransition, wallpaper } : undefined;
      }
      if (payload.notificationSeconds !== undefined) {
        if (!isNotificationDuration(payload.notificationSeconds)) return send(400, { error: 'Invalid notification duration.' });
        next.screenSaver = { ...previous.screenSaver ?? defaultScreenSaver, notificationSeconds: payload.notificationSeconds };
      }
      if (payload.preferences === undefined && payload.wallAppearance === undefined && payload.notificationSeconds === undefined) return send(400, { error: 'No system preferences were supplied.' });
      configuration = next;
    }
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0
      || !isDashboardConfiguration(configuration)) {
      return send(400, { error: 'The layout has invalid settings.' });
    }
    const appearanceChanged = previous.wallAppearance?.theme !== configuration.wallAppearance?.theme
      || previous.wallAppearance?.accent !== configuration.wallAppearance?.accent
      || previous.wallAppearance?.textSize !== configuration.wallAppearance?.textSize
      || previous.wallAppearance?.appClock !== configuration.wallAppearance?.appClock
      || !sameWallpaper(previous.wallAppearance?.wallpaper, configuration.wallAppearance?.wallpaper)
      || previous.wallAppearance?.appTransition !== configuration.wallAppearance?.appTransition;
    if (!preferencesRequest && appearanceChanged && revision === previousRevision) {
      return send(403, { error: 'Change appearance directly on the wall under Appearance.' });
    }
    const saver = preferencesRequest ? configuration.screenSaver : previous.screenSaver;
    const nextConfiguration = {
      ...configuration,
      screenSaver: saver && {
        ...saver, boardSource: availableBoardSource(configuration.moduleSettings.letterBoard, saver.boardSource),
      },
    };
    if (!update.run(JSON.stringify(nextConfiguration), revision).changes) {
      if (preferencesRequest) return send(409, { error: 'Settings changed on another screen. Review the latest values and try again.', latest: preferencesSnapshot() });
      return send(409, { error: 'Another screen saved a newer layout.', latest: snapshot() });
    }
    try {
      for (const [index, module] of configuration.modules.entries()) {
        const before = previous.modules[index];
        if (before.id !== module.id || before.enabled !== module.enabled || before.size !== module.size) {
          activity.logger(module.id).log('info', 'Dashboard placement or visibility updated.');
        }
      }
      if (JSON.stringify(previous.moduleSettings.agenda) !== JSON.stringify(configuration.moduleSettings.agenda)) {
        activity.logger('agenda').log('info', 'Calendar display settings saved.');
      }
      if (previous.moduleSettings.letterBoard.message !== configuration.moduleSettings.letterBoard.message) {
        activity.logger('letter-board').log('info', 'Letter Board message updated.');
        activity.logger('letter-board').push('Letter Board message updated.', 'momentary');
      }
      if (JSON.stringify(previous.regionalPreferences) !== JSON.stringify(configuration.regionalPreferences)) {
        activity.logger('system').log('info', 'Regional preferences saved.');
      }
      if (appearanceChanged) {
        activity.logger('system').log('info', 'Wall appearance settings saved.');
      }
    } catch {
      console.error('Daylight could not record layout activity.');
    }
    return send(200, preferencesRequest ? preferencesSnapshot() : snapshot());
  }

  return {
    remotePlay: openRemotePlay(database, unlocked),
    snapshot,
    reminders: openReminders(database),
    deliveries: openDeliveries(database, activity),
    cast: castPreferences(database),
    musicSettings: music.snapshot,
    reportDisplay: orientation.report,
    activity,
    unlocked,
    calendarSources,
    initializeFamily,
    familySnapshot,
    saveFamily,
    saveCalendarSettings,
    handle(request: IncomingMessage, response: ServerResponse, syncActivity?: () => void) {
      void handle(request, response, syncActivity).catch((error: unknown) => {
        console.error('Layout request failed', error);
        if (!response.headersSent) response.writeHead(500);
        response.end();
      });
    },
    close: () => database.close(),
  };
}
