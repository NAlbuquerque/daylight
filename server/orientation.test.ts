import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import type { OrientationStatus } from '../src/domain/orientation';
import { openKioskRoute } from './kiosk';
import { openLayout } from './layout';
import { openOrientation } from './orientation';

const active = (rotation: string) => new URLSearchParams({ display: 'ready', output: 'HDMI-A-1', rotation });

it('reverts a preview if it expires and rejects a late confirmation', () => {
  vi.useFakeTimers();
  const database = new DatabaseSync(':memory:');
  try {
    const screen = openOrientation(database);
    expect(screen.report(active('normal'))).toBe('auto');
    expect(screen.change({ revision: 0, orientation: '90' }).code).toBe(200);
    const previewId = screen.status().preview?.id;
    expect(previewId).toBeTruthy();
    expect(screen.report(active('normal'))).toBe('HDMI-A-1 90 30 normal');
    expect(screen.change({ revision: 0, orientation: '90', previewId }).code).toBe(409);
    screen.report(active('90'));
    vi.advanceTimersByTime(31000);
    expect(screen.report(active('90'))).toBe('HDMI-A-1 normal');
    expect(screen.change({ revision: 0, orientation: '90', previewId }).code).toBe(409);
    expect(screen.status().lock).toBeUndefined();
    expect(screen.report(active('normal'))).toBe('probe');
    vi.advanceTimersByTime(11000);
    expect(screen.status().issue).toBe('offline');
    expect(screen.change({ revision: 0, orientation: '90' }).code).toBe(409);
  } finally {
    database.close();
    vi.useRealTimers();
  }
});

it('keeps saved rotation independent of layout edits and restricts reports and remote changes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'daylight-display-'));
  const layout = openLayout(dir, '123456');
  const kiosk = openKioskRoute(layout.unlocked, layout.reportDisplay);
  const server = createServer((req, res) => {
    if (req.url?.startsWith('/api/kiosk')) kiosk(req, res);
    else layout.handle(req, res);
  }).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing server address');
    const origin = 'http://127.0.0.1:' + address.port;
    const endpoint = origin + '/api/orientation';
    const headers = { Origin: origin, 'Content-Type': 'application/json', 'X-Forwarded-For': '192.168.1.10' };
    const unlock = await fetch(origin + '/api/access', { method: 'PUT', headers, body: JSON.stringify({ action: 'unlock', pin: '123456' }) });
    const Cookie = unlock.headers.get('set-cookie')!.split(';')[0];
    const read = () => fetch(endpoint, { headers: { ...headers, Cookie } }).then((response) => response.json() as Promise<OrientationStatus>);
    const change = (orientation: string, revision: number, previewId?: string, extra = { Cookie, Origin: origin }) =>
      fetch(endpoint, { method: 'PUT', headers: { ...headers, ...extra }, body: JSON.stringify({ orientation, revision, previewId }) });
    const report = (rotation: string, extra = {}) => new Promise<{ status?: number; text: string }>((resolve, reject) => {
      const req = request(origin + '/api/kiosk?mode=kiosk&' + active(rotation), {
        method: 'POST', headers: { 'X-Daylight-Launcher': '1', ...extra },
      }, (response) => {
        let text = '';
        response.on('data', (chunk) => { text += chunk; });
        response.on('end', () => resolve({ status: response.statusCode, text }));
      });
      req.on('error', reject);
      req.end();
    });
    expect((await fetch(endpoint, { headers })).status).toBe(401);
    expect((await change('90', 0, undefined, { Cookie: '', Origin: origin })).status).toBe(401);
    expect((await change('90', 0, undefined, { Cookie, Origin: 'http://invalid.test' })).status).toBe(403);
    expect((await report('90', headers)).status).toBe(403);
    expect((await report('90', { Origin: origin })).status).toBe(403);
    expect((await change('90', 0)).status).toBe(409);
    expect((await report('90')).text).toBe('kiosk probe');
    expect((await change('flipped', 0)).status).toBe(400);
    expect((await change('90', 0)).status).toBe(200);
    expect((await report('normal')).text).toBe('kiosk HDMI-A-1 90');
    expect((await change('auto', 0)).status).toBe(409);
    await report('90');
    await change('270', 1);
    const trial = (await read()).preview!;
    expect(trial.rotation).toBe('270');
    await report('270');
    expect((await change('cancel', 1, trial.id)).status).toBe(200);
    expect((await report('270')).text).toBe('kiosk HDMI-A-1 90');
    await report('90');
    await change('180', 1);
    const next = (await read()).preview!;
    await report('180');
    expect((await change('180', 1, next.id)).status).toBe(200);
    expect(layout.snapshot().revision).toBe(0);
    const reopened = openLayout(dir, '123456');
    try {
      expect(reopened.reportDisplay(active('normal'))).toBe('HDMI-A-1 180');
    } finally { reopened.close(); }
    expect((await change('auto', 2)).status).toBe(200);
    expect((await read()).lock).toBeUndefined();
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    layout.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
