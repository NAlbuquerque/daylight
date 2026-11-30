import { createHash, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { openActivity } from './activity.ts';
import { DatabaseSync } from 'node:sqlite';
import {
  defaultConfiguration,
  isDashboardConfiguration,
  readDashboardConfiguration,
} from '../src/domain/dashboard.ts';

export function openLayout(dataDirectory: string, pin?: string) {
  if (pin && !/^\d{6,}$/.test(pin)) throw new Error('HOMECALENDAR_PIN must contain at least six digits.');
  mkdirSync(dataDirectory, { recursive: true, mode: 0o700 });
  const database = new DatabaseSync(join(dataDirectory, 'layout.sqlite'));
  database.exec('PRAGMA busy_timeout = 3000; CREATE TABLE IF NOT EXISTS layout (id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, configuration TEXT NOT NULL)');
  database.prepare('INSERT OR IGNORE INTO layout VALUES (1, 0, ?)').run(JSON.stringify(defaultConfiguration));
  const select = database.prepare('SELECT revision, configuration FROM layout WHERE id = 1');
  const update = database.prepare('UPDATE layout SET revision = revision + 1, configuration = ? WHERE id = 1 AND revision = ?');
  const pinHash = pin ? createHash('sha256').update(pin).digest() : null;
  const activity = openActivity(database);
  const failures = new Map<string, { count: number; until: number }>();

  function snapshot() {
    const row = select.get() as { revision: number; configuration: string };
    return {
      revision: row.revision,
      configuration: readDashboardConfiguration(JSON.parse(row.configuration)) ?? defaultConfiguration,
      requiresPin: Boolean(pinHash),
    };
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    function send(status: number, body: unknown) {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(body));
    }

    const activityRequest = request.url === '/api/activity';
    function sendActivity() {
      return send(200, { ...activity.snapshot(), requiresPin: Boolean(pinHash) });
    }
    if (request.method === 'GET') return activityRequest ? sendActivity() : send(200, snapshot());
    if (request.method !== 'PUT') {
      response.setHeader('Allow', 'GET, PUT');
      return send(405, { error: 'Method unavailable.' });
    }
    const origin = request.headers.origin;
    if (origin !== `http://${request.headers.host}` && origin !== `https://${request.headers.host}`) {
      return send(403, { error: 'Open the editor from the same Daylight address.' });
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
    let payload: { revision?: unknown; configuration?: unknown; pin?: unknown; action?: unknown; id?: unknown };
    try {
      for await (const chunk of request.setEncoding('utf8').iterator({ destroyOnReturn: false })) {
        body += chunk;
        if (body.length > 8192) {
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

    if (pinHash) {
      const now = Date.now();
      for (const [key, failure] of failures) {
        if (failure.until <= now) failures.delete(key);
      }
      const prior = failures.get(address);
      if (prior && prior.count >= 5) return send(429, { error: 'Too many attempts. Try again in one minute.' });
      const submitted = createHash('sha256').update(typeof payload.pin === 'string' ? payload.pin : '').digest();
      if (!timingSafeEqual(pinHash, submitted)) {
        failures.set(address, { count: (prior?.count ?? 0) + 1, until: prior?.until ?? now + 60_000 });
        return send(401, { error: 'Incorrect edit PIN.' });
      }
      failures.delete(address);
    }
    if (activityRequest) {
      if (payload.action === 'clear') activity.clearEvents();
      else if (payload.action === 'dismiss' && typeof payload.id === 'number' && Number.isSafeInteger(payload.id)) {
        activity.dismiss(payload.id);
      } else return send(400, { error: 'Invalid event action.' });
      return sendActivity();
    }

    const { revision } = payload;
    const { configuration } = payload;
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0
      || !isDashboardConfiguration(configuration)) {
      return send(400, { error: 'The layout has invalid settings.' });
    }
    const previous = snapshot().configuration;
    if (!update.run(JSON.stringify(configuration), revision).changes) {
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
    } catch {
      console.error('Daylight could not record layout activity.');
    }
    return send(200, snapshot());
  }

  return {
    snapshot,
    activity,
    handle(request: IncomingMessage, response: ServerResponse) {
      void handle(request, response).catch((error: unknown) => {
        console.error('Layout request failed', error);
        if (!response.headersSent) response.writeHead(500);
        response.end();
      });
    },
    close: () => database.close(),
  };
}
