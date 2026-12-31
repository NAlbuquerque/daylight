import type { DatabaseSync } from 'node:sqlite';
import qrcode from 'qrcode-generator';
import type { WifiSettings } from '../src/domain/guestWifi.ts';

export function wifiPayload(ssid: string, password: string) {
  const escape = (value: string) => value.replace(/[\\;,":]/g, '\\$&');
  return 'WIFI:T:WPA;S:' + escape(ssid) + ';P:' + escape(password) + ';;';
}

function generate(ssid: string, password: string) {
  const qr = qrcode(0, 'M');
  // Byte mode takes one byte per character. Preserve UTF-8 network names.
  qr.addData(Buffer.from(wifiPayload(ssid, password)).toString('latin1'), 'Byte');
  qr.make();
  const length = qr.getModuleCount();
  return JSON.stringify(Array.from({ length }, (_, y) =>
    Array.from({ length }, (_, x) => qr.isDark(y, x) ? '1' : '0').join('')));
}

export function openGuestWifi(db: DatabaseSync) {
  // The QR itself contains the password. Never include it in a settings snapshot.
  db.exec("CREATE TABLE IF NOT EXISTS guest_wifi (id INTEGER PRIMARY KEY, revision INTEGER, ssid TEXT, visible INTEGER, qr TEXT); INSERT OR IGNORE INTO guest_wifi VALUES (1, 0, '', 0, '')");
  const read = db.prepare('SELECT revision, ssid, visible FROM guest_wifi WHERE id=1');
  const update = db.prepare('UPDATE guest_wifi SET revision=revision+1, ssid=?, visible=?, qr=COALESCE(?,qr) WHERE id=1 AND revision=?');
  function settings(): WifiSettings {
    const row = read.get()!;
    return { revision: Number(row.revision), ssid: String(row.ssid), showOnWall: !!row.visible };
  }
  function wallRevision() {
    const row = settings();
    return row.showOnWall ? row.revision : 0;
  }
  return {
    settings, wallRevision,
    code(wall: boolean) {
      if (wall && (!wallRevision() || !db.prepare('SELECT 1 FROM party_albums WHERE live=1').get())) return;
      const row = db.prepare('SELECT ssid, qr FROM guest_wifi WHERE id=1').get()!;
      if (row.qr) return { ssid: row.ssid, rows: JSON.parse(String(row.qr)) };
    },
    apply(input: { revision?: unknown; ssid?: unknown; password?: unknown; showOnWall?: unknown; action?: unknown }) {
      const { revision, ssid, password, showOnWall } = input;
      const current = settings();
      const conflict = { code: 409, body: { error: 'Guest Wi-Fi changed. Reload settings before applying.' } };
      if (revision !== current.revision) return conflict;
      if (input.action === 'forget') {
        if (!update.run('', 0, '', revision).changes) return conflict;
      } else {
        if (typeof ssid !== 'string' || !ssid.trim() || Buffer.byteLength(ssid) > 32 || /\p{Cc}/u.test(ssid)
          || typeof showOnWall !== 'boolean') return { code: 400, body: { error: 'Enter a network name up to 32 bytes.' } };
        if (typeof password !== 'string' || ((password || ssid !== current.ssid) &&
          (Buffer.byteLength(password) < 8 || (Buffer.byteLength(password) > 63 && !/^[a-f0-9]{64}$/i.test(password)) || /\p{Cc}/u.test(password)))) {
          return { code: 400, body: { error: 'Enter the WPA password for this network (8–63 bytes or a 64-digit hex key).' } };
        }
        if (!update.run(ssid, Number(showOnWall), password ? generate(ssid, password) : null, revision).changes) return conflict;
      }
      return { code: 200, body: settings() };
    },
  };
}
