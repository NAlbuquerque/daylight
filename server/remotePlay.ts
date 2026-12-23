import type { DatabaseSync } from 'node:sqlite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIPv4 } from 'node:net';
import { sameDaylightOrigin } from './device-access.ts';

export function openRemotePlay(db: DatabaseSync, unlocked: (request: IncomingMessage) => boolean) {
  db.exec(`CREATE TABLE IF NOT EXISTS remote_play (
    id INTEGER PRIMARY KEY CHECK(id = 1), nickname TEXT, host TEXT, revision INTEGER);
    INSERT OR IGNORE INTO remote_play VALUES (1, '', '', 0)`);
  const read = db.prepare('SELECT nickname, host, revision FROM remote_play WHERE id = 1');
  const save = db.prepare('UPDATE remote_play SET nickname=?, host=?, revision=revision+1 WHERE revision=?');
  let seen = 0;
  let state = 'offline';
  let pending = '';
  let until = 0;
  function status() {
    if (Date.now() - seen >= 8000) { state = 'offline'; pending = ''; }
    if (Date.now() >= until) pending = '';
    return pending ? 'pending' : state;
  }

  function heartbeat(report: string | null) {
    if (!report || !['missing', 'ready', 'running', 'failed'].includes(report)) return '';
    status();
    seen = Date.now();
    state = report;
    const command = pending;
    pending = '';
    if (command === 'sent' || !command || state === 'missing' || (state === 'running') !== (command === 'stop')) return '';
    pending = 'sent';
    return 'ps5|' + command + '\n';
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const send = (code: number, data: unknown) => response.writeHead(code, {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store',
    }).end(JSON.stringify(data));
    try {
      if (!unlocked(request)) return send(401, { error: 'Unlock Daylight to manage Remote Play.' });
      const snapshot = () => ({ ...read.get(), state: status() });
      if (request.method === 'GET') return send(200, snapshot());
      if (request.method !== 'POST') return send(405, {});
      if (!sameDaylightOrigin(request)) return send(403, { error: 'Open Daylight directly.' });
      let body = '';
      request.setEncoding('utf8');
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 1024) return send(413, {});
      }
      const { action, nickname, host, revision } = JSON.parse(body);
      const current = read.get()!;
      if (revision !== current.revision) return send(409, { error: 'Settings changed. Reload before continuing.' });
      if (action === 'apply') {
        if (typeof nickname !== 'string' || typeof host !== 'string' ||
            ((nickname || host) && (!/^[a-zA-Z0-9][a-zA-Z0-9 ._-]{0,31}$/.test(nickname) ||
              !isIPv4(host) || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)))) {
          return send(400, { error: 'Enter a console nickname and private IPv4 address, or clear both fields.' });
        }
        save.run(nickname, host, revision);
        return send(200, snapshot());
      }
      if (!['setup', 'play', 'stop'].includes(action)) return send(400, {});
      const live = status();
      if (action === 'stop' ? live !== 'running' : !['ready', 'failed'].includes(live)) {
        return send(409, { error: 'Check the Pi launcher and refresh Remote Play.' });
      }
      if (action === 'play' && !current.host) return send(400, { error: 'Apply console settings first.' });
      pending = action === 'play' ? `play|${current.nickname}|${current.host}` : action;
      until = Date.now() + 7000;
      return send(202, snapshot());
    } catch {
      return send(400, { error: 'Could not process Remote Play request.' });
    }
  }
  return { status, heartbeat, handle };
}
