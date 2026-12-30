import { DatabaseSync } from 'node:sqlite';
import { iCloudConnection } from './icloud.ts';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import type { CalendarSettingsSnapshot } from '../../src/modules/today/settings.ts';
import { openLayout } from '../layout.ts';
import { openCalendarIntegration } from './settings.ts';
import { visibleTodayEvents, type CalendarSnapshot } from '../../src/modules/today/events.ts';

const provider = vi.hoisted(() => ({
  fetchCalendars: vi.fn(),
  fetchCalendarObjects: vi.fn(),
}));
vi.mock('tsdav', () => ({ createDAVClient: async () => provider }));

it('discovers privately, saves independent calendar uses and reloads them without restarting', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-calendar-'));
  const env = {
    HOMECALENDAR_ICLOUD_ACCOUNT: 'family@example.test',
    HOMECALENDAR_ICLOUD_APP_PASSWORD: 'test-secret',
    HOMECALENDAR_ICLOUD_CALENDARS: 'Family,Countdowns',
    HOMECALENDAR_COUNTDOWN_CALENDAR: 'Countdowns',
  };
  const names = ['Family', 'Countdowns', 'Mela', 'Private'];
  provider.fetchCalendars.mockRejectedValueOnce(new Error('test-secret')).mockResolvedValue(
    names.map((displayName) => ({ displayName, url: 'private-url' })),
  );
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10).replaceAll('-', '');
  provider.fetchCalendarObjects.mockImplementation(async ({ calendar }) => {
    const name = calendar.displayName;
    const title = name === 'Countdowns' ? 'Trip' : name + ' [Countdown]';
    return [{ data: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:' + name,
      'ATTENDEE;CN=Taylor:mailto:TAYLOR@example.test', 'ATTENDEE:mailto:guest@example.test',
      'SUMMARY:' + title, 'DTSTART;VALUE=DATE:' + tomorrow, 'DESCRIPTION:#sticky',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P2D', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n') }];
  });
  let layout = openLayout(directory, '123456');
  let calendar = openCalendarIntegration(env, layout);
  const server = createServer((request, response) => {
    if (request.url === '/api/access') return layout.handle(request, response);
    void calendar(request, response);
  }).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing address');
    const origin = 'http://127.0.0.1:' + address.port;
    const url = origin + '/api/calendar-settings';
    const headers = { origin, 'Content-Type': 'application/json' };
    expect((await fetch(url)).status).toBe(401);
    expect((await fetch(url, { method: 'PUT', headers })).status).toBe(401);
    expect(provider.fetchCalendars).not.toHaveBeenCalled();
    const unlock = await fetch(origin + '/api/access', {
      method: 'PUT', headers, body: JSON.stringify({ action: 'unlock', pin: '123456' }),
    });
    const admin = { ...headers, cookie: unlock.headers.get('set-cookie')!.split(';')[0] };
    const find = async () => await fetch(url, { headers: admin }).then((response) => response.json()) as CalendarSettingsSnapshot;
    expect(await find()).toMatchObject({ available: false, calendars: [{ label: 'Family' }, { label: 'Countdowns' }] });
    const options = await find();
    expect(JSON.stringify(options)).not.toMatch(/test-secret|private-url|family@example/);
    expect(options.calendars).toMatchObject([
      { connected: true, countdown: 'marked' }, { connected: true, countdown: 'all' },
      { connected: false, showInCalendar: false, countdown: 'off' }, { connected: false },
    ]);
    expect(provider.fetchCalendarObjects).not.toHaveBeenCalled();
    const wall = async () => await fetch(origin + '/api/calendars?timeZone=UTC&week=1&upcoming=1',
      { headers: { 'X-Daylight-Calendar': '1' } }).then((response) => response.json()) as CalendarSnapshot;
    expect((await wall()).calendars).toHaveLength(2);
    const [family, countdowns, mela] = options.calendars;
    const apply = (calendars: unknown[], revision = options.revision, from = origin) => fetch(url, {
      method: 'PUT', headers: { ...admin, origin: from }, body: JSON.stringify({ revision, calendars }),
    });
    expect((await apply([], 0, 'https://elsewhere.test')).status).toBe(403);
    expect((await apply([family, family])).status).toBe(400);
    expect((await apply([{ ...family, id: 'source-' + 'a'.repeat(24) }])).status).toBe(422);
    expect((await apply([{ ...family, persistentAlerts: 'unknown' }])).status).toBe(400);
    const selected = [{ ...family, persistentAlerts: 'marked' }, { ...countdowns, showInCalendar: false }, { ...mela, meals: true }];
    const person = { name: 'Taylor', email: 'taylor@example.test' };
    const profiles = [person, { name: 'Alex', email: 'alex@example.test' }];
    const familyUrl = origin + '/api/family';
    const getFamily = () => fetch(familyUrl, { headers: admin }).then(response => response.json());
    const saveFamily = (profiles: unknown, revision = 0, from = origin) => fetch(familyUrl, {
      method: 'PUT', headers: { ...admin, origin: from }, body: JSON.stringify({ revision, profiles }),
    });
    expect((await fetch(familyUrl)).status).toBe(401);
    expect(await getFamily()).toEqual({ revision: 0, profiles: [] });
    expect((await saveFamily([], 0, 'https://elsewhere.test')).status).toBe(403);
    expect((await saveFamily([person, person])).status).toBe(400);
    expect((await saveFamily([{ ...person, photo: 'https://example.test' }])).status).toBe(400);
    expect((await saveFamily(profiles)).status).toBe(200);
    const conflict = await saveFamily([]);
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ latest: { revision: 1, profiles } });
    expect((await wall()).family?.[0].name).toBe('Taylor');
    const saved = await apply(selected);
    expect(saved.status).toBe(200);
    expect((await apply([])).status).toBe(409);
    const data = await wall();
    expect(data.reminders).toHaveLength(1);
    expect(data.week!.events[0].persistent).toBe(true);
    expect(JSON.stringify(data)).not.toContain('#sticky');
    const reminder = data.reminders![0];
    expect(reminder.title).toBe('Family [Countdown]');
    expect(data.family).toEqual([{ name: 'Taylor', ids: [data.week!.events[0].id] }]);
    expect(JSON.stringify(data)).not.toMatch(/example.test|Alex/i);
    expect(JSON.stringify(layout.snapshot())).not.toContain('Taylor');
    expect(data.calendars.map(({ label }) => label)).toEqual(names.slice(0, 3));
    expect(visibleTodayEvents(data.week!.events, layout.snapshot().configuration.moduleSettings.agenda, data.calendars)
      .map(({ title }) => title)).toEqual(['Family [Countdown]']);
    expect(data.upcoming).toMatchObject({ events: [{ title: 'Family' }, { title: 'Trip' }] });
    expect(provider.fetchCalendars).toHaveBeenCalledTimes(2);
    // Initially both sources appear in both modules (4 reads). After Apply,
    // only Family needs an agenda read, and both still need countdowns (3).
    await wall();
    expect(provider.fetchCalendarObjects).toHaveBeenCalledTimes(7);
    const reads = provider.fetchCalendarObjects.mock.calls.map(([options]) => options.calendar.displayName);
    expect(reads.filter((name) => name === 'Family')).toHaveLength(4);
    expect(reads.filter((name) => name === 'Countdowns')).toHaveLength(3);
    expect(reads).not.toContain('Mela');
    expect((await fetch(origin + '/api/calendars')).status).toBe(200);
    expect(await fetch(origin + '/api/calendars').then((response) => response.text())).not.toContain('Mela');
    layout.close();
    layout = openLayout(directory, '123456');
    calendar = openCalendarIntegration(env, layout);
    const dashboard = (query: string) => fetch(origin + '/api/calendars?timeZone=UTC&today=0' + query,
      { headers: { 'X-Daylight-Calendar': '1' } }).then((response) => response.json());
    await dashboard('');
    expect(provider.fetchCalendarObjects).toHaveBeenCalledTimes(7);
    await Promise.all([dashboard('&upcoming=1'), dashboard('&upcoming=1')]);
    expect(provider.fetchCalendarObjects).toHaveBeenCalledTimes(9);
    await wall();
    expect((await wall()).reminders).toEqual([reminder]);
    const dismiss = (from: string, id = reminder.id) => fetch(origin + '/api/calendar-reminders?id=' + id, {
      method: 'POST', headers: { origin: from, 'X-Daylight-Calendar': '1' },
    });
    expect((await dismiss('http://example.test')).status).toBe(403);
    expect((await dismiss(origin, 'invalid')).status).toBe(400);
    expect((await dismiss(origin)).status).toBe(204);
    expect((await dismiss(origin)).status).toBe(204);
    expect((await wall()).reminders).toBeUndefined();
    expect(layout.snapshot().revision).toBe(1);
    expect(provider.fetchCalendarObjects).toHaveBeenCalledTimes(10);
    expect(await getFamily()).toEqual({ revision: 1, profiles });
    expect(await find()).not.toHaveProperty('profiles');
    expect((await find()).calendars[2]).toMatchObject({ connected: true, showInCalendar: false, countdown: 'off' });
    const mealData = await Promise.all([dashboard('&meals=1'), dashboard('&meals=1')]);
    expect(mealData[0]).toMatchObject({ calendars: [{ label: 'Mela' }], data: { events: [{ title: 'Mela [Countdown]' }] } });
    expect(provider.fetchCalendarObjects).toHaveBeenCalledTimes(11);
    expect((await apply([{ ...mela, meals: 'invalid' }], 1)).status).toBe(400);
    expect((await apply([{ ...mela, school: 'invalid' }], 1)).status).toBe(400);
    expect((await apply([{ ...mela, school: true }, { ...family, school: true }], 1)).status).toBe(400);
    expect((await apply([{ ...mela, school: true, showInCalendar: false }], 1)).status).toBe(200);
    expect((await find()).calendars.find(item => item.id === mela.id)?.school).toBe(true);
    const school = await Promise.all([dashboard('&week=1'), dashboard('&week=1')]);
    expect(school[0]).toMatchObject({ week: {
      events: [], school: { id: mela.id, events: [{ title: 'Mela [Countdown]' }] },
    } });
    expect(provider.fetchCalendarObjects).toHaveBeenCalledTimes(12);
    expect((await apply([], 2)).status).toBe(200);
    expect(await getFamily()).toEqual({ revision: 1, profiles });
    expect(await find()).not.toHaveProperty('profiles');
    expect((await wall()).calendars).toEqual([]);
    expect(await dashboard('&meals=1')).toMatchObject({ calendars: [], data: { events: [] } });
    expect(provider.fetchCalendarObjects).toHaveBeenCalledTimes(12);
  } finally {
    server.close();
    layout.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('imports active calendar profiles once and retains independent edits without iCloud', () => {
  const directory = mkdtempSync(join(tmpdir(), 'daylight-family-'));
  const env = { HOMECALENDAR_ICLOUD_ACCOUNT: 'family@example.test' };
  const profiles = [{ name: 'Sam', email: 'sam@example.test', photo: 'data:image/jpeg;base64,/9j/AAAA' }];
  const db = new DatabaseSync(join(directory, 'layout.sqlite'));
  db.exec('CREATE TABLE calendar_family (account TEXT PRIMARY KEY, profiles TEXT NOT NULL)');
  db.prepare('INSERT INTO calendar_family VALUES (?, ?)').run(iCloudConnection(env)!.account, JSON.stringify(profiles));
  db.close();
  const layout = openLayout(directory);
  try {
    openCalendarIntegration({}, layout);
    expect(layout.familySnapshot().profiles).toEqual([]);
    openCalendarIntegration(env, layout);
    expect(layout.familySnapshot()).toEqual({ revision: 0, profiles });
    openCalendarIntegration({}, layout);
    expect(layout.saveFamily([], 0)).toBe(true);
    openCalendarIntegration(env, layout);
    expect(layout.familySnapshot()).toEqual({ revision: 1, profiles: [] });
  } finally {
    layout.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
