import { createServer } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultConfiguration } from '../../src/domain/dashboard.ts';
import type { CalendarSnapshot } from '../../src/modules/today/events.ts';
import { iCloudCalendar } from './icloud.ts';
import { readICalendar } from './ical.ts';
import { openCalendarRoute } from './route.ts';
import { calendarDay } from './source.ts';

const now = new Date('2026-11-01T15:00:00Z');
const env = {
  HOMECALENDAR_ICLOUD_ACCOUNT: 'family@example.test',
  HOMECALENDAR_ICLOUD_APP_PASSWORD: 'example-password',
  HOMECALENDAR_ICLOUD_CALENDARS: 'Family, School',
};
const familyCalendar = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'
  + 'BEGIN:VEVENT\r\nUID:holiday\r\nSUMMARY:Family trip\r\nDTSTART;VALUE=DATE:20261031\r\nDTEND;VALUE=DATE:20261102\r\nEND:VEVENT\r\n'
  + 'BEGIN:VEVENT\r\nUID:lunch\r\nSUMMARY:Lunch\r\nDTSTART;TZID=America/New_York:20261025T120000\r\n'
  + 'RRULE:FREQ=WEEKLY;COUNT=3\r\nEND:VEVENT\r\n'
  + 'BEGIN:VEVENT\r\nUID:lunch\r\nRECURRENCE-ID;TZID=America/New_York:20261101T120000\r\n'
  + 'SUMMARY:Brunch\r\nDTSTART;TZID=America/New_York:20261101T110000\r\nLOCATION:Home\r\nEND:VEVENT\r\n'
  + 'BEGIN:VEVENT\r\nUID:yesterday\r\nSUMMARY:Yesterday\r\nDTSTART;VALUE=DATE:20261031\r\nDTEND;VALUE=DATE:20261101\r\nEND:VEVENT\r\n'
  + 'BEGIN:VEVENT\r\nUID:cancelled\r\nDTSTART:20261101T140000Z\r\nSTATUS:CANCELLED\r\nEND:VEVENT\r\n'
  + 'END:VCALENDAR\r\n';

function davResponse(path: string, properties: string) {
  return `<d:response><d:href>${path}</d:href><d:propstat><d:prop>${properties}</d:prop>
    <d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
}

function multiStatus(...responses: string[]) {
  return new Response(`<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">${responses.join('')}</d:multistatus>`, {
    status: 207,
    headers: { 'Content-Type': 'application/xml' },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('calendar sources', () => {
  it('uses the display day across DST and preserves all-day and moved recurring events', () => {
    const day = calendarDay('America/New_York', now);
    expect(day.start.toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(day.end.toISOString()).toBe('2026-11-02T05:00:00.000Z');
    expect(readICalendar(familyCalendar, 'family', day)).toMatchObject([
      { title: 'Family trip', startsAt: '2026-11-01', allDay: true },
      { title: 'Brunch', startsAt: '2026-11-01T16:00:00.000Z', allDay: false, location: 'Home' },
    ]);
  });

  it('discovers the shared Family calendar and reads only explicitly configured calendars', async () => {
    const requests: string[] = [];
    vi.stubGlobal('fetch', async (input: URL, init: RequestInit) => {
      const { hostname, pathname } = input;
      const method = init.method;
      requests.push(`${method} ${hostname}${pathname}`);
      expect(new Headers(init.headers).get('authorization')).toBe(
        `Basic ${Buffer.from('family@example.test:example-password').toString('base64')}`,
      );
      if (pathname === '/.well-known/caldav') {
        return new Response(null, { status: 301, headers: { Location: 'https://p03-caldav.icloud.com/' } });
      }
      if (pathname === '/') return multiStatus(davResponse('/', '<d:current-user-principal><d:href>/user/</d:href></d:current-user-principal>'));
      if (pathname === '/user/') return multiStatus(davResponse('/user/', '<c:calendar-home-set><d:href>/user/calendars/</d:href></c:calendar-home-set>'));
      if (pathname === '/user/calendars/') {
        const collection = '<d:resourcetype><d:collection/><c:calendar/></d:resourcetype>';
        return multiStatus(
          davResponse('/user/calendars/family/', `<d:displayname>Family</d:displayname>${collection}`),
          davResponse('/user/calendars/personal/', `<d:displayname>Personal</d:displayname>${collection}`),
        );
      }
      if (method === 'PROPFIND') return multiStatus(davResponse(pathname, '<d:supported-report-set/>'));
      if (method === 'REPORT' && pathname === '/user/calendars/family/') {
        return multiStatus(davResponse(`${pathname}family.ics`,
          `<d:getetag>family</d:getetag><c:calendar-data><![CDATA[${familyCalendar}]]></c:calendar-data>`));
      }
      throw new Error('Unexpected CalDAV request.');
    });

    const source = iCloudCalendar(env)!;
    const day = calendarDay('America/New_York', now);
    const [result, week] = await Promise.all([
      source.readDay(day),
      source.readDay(calendarDay('America/New_York', now, 0, 7)),
    ]);
    expect(week.events.some(({ title }) => title === 'Brunch')).toBe(true);
    expect(requests.filter((request) => request.endsWith('/.well-known/caldav'))).toHaveLength(1);
    expect(result.events.map(({ title }) => title)).toEqual(['Family trip', 'Brunch']);
    expect(result.unavailable).toEqual([source.calendars[1].id]);
    expect(requests.filter((request) => request.startsWith('REPORT'))).toEqual([
      'REPORT p03-caldav.icloud.com/user/calendars/family/',
      'REPORT p03-caldav.icloud.com/user/calendars/family/',
    ]);
  });

  it('keeps same-day countdowns and rotates expired events out of the shared provider snapshot', async () => {
    const localFetch = fetch;
    const report = vi.fn(() => {
      const birthday = 'BEGIN:VEVENT\r\nUID:birthday\r\nSUMMARY:Alex’s birthday\r\nDTSTART;VALUE=DATE:20261101\r\nEND:VEVENT\r\n';
      const items = Array.from({ length: 4 }, (_, index) =>
        `BEGIN:VEVENT\r\nUID:party-${index}\r\nSUMMARY:Party ${index} [Countdown]\r\nDTSTART:20261101T150${index + 1}00Z\r\nEND:VEVENT\r\n`).join('');
      return multiStatus(davResponse('/calendars/family/countdown.ics',
        `<d:getetag>countdown</d:getetag><c:calendar-data><![CDATA[BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${birthday}${items}END:VCALENDAR\r\n]]></c:calendar-data>`));
    });
    vi.stubGlobal('fetch', async ({ pathname }: URL, { method }: RequestInit) => {
      if (pathname === '/.well-known/caldav') return new Response(null, {
        status: 301, headers: { Location: 'https://p03-caldav.icloud.com/' },
      });
      if (pathname === '/') return multiStatus(davResponse('/', '<d:current-user-principal><d:href>/user/</d:href></d:current-user-principal>'));
      if (pathname === '/user/') return multiStatus(davResponse('/user/', '<c:calendar-home-set><d:href>/calendars/</d:href></c:calendar-home-set>'));
      if (pathname === '/calendars/') return multiStatus(davResponse('/calendars/family/',
        '<d:displayname>Family</d:displayname><d:resourcetype><c:calendar/></d:resourcetype>'));
      if (method === 'PROPFIND') return multiStatus(davResponse(pathname, '<d:supported-report-set/>'));
      if (method === 'REPORT' && pathname === '/calendars/family/') return report();
      throw new Error('Unexpected CalDAV request.');
    });

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T15:00:59Z'));
    const server = createServer(openCalendarRoute({ ...env, HOMECALENDAR_ICLOUD_CALENDARS: 'Family' }));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Test server has no address.');
      const url = `http://127.0.0.1:${address.port}/api/calendars?timeZone=America%2FNew_York&upcoming=1`;
      async function countdownTitles() {
        const snapshot = await localFetch(url, { headers: { 'X-Daylight-Calendar': '1' } })
          .then((response) => response.json()) as CalendarSnapshot;
        return snapshot.upcoming?.status === 'ready' ? snapshot.upcoming.events.map(({ title }) => title) : [];
      }

      expect(await countdownTitles()).toEqual(['Alex’s birthday', 'Party 0', 'Party 1']);
      vi.setSystemTime(new Date('2026-11-01T15:01:00Z'));
      expect(await countdownTitles()).toEqual(['Alex’s birthday', 'Party 1', 'Party 2']);
      expect(report).toHaveBeenCalledTimes(2);
      vi.setSystemTime(new Date('2026-11-02T04:59:59Z'));
      expect(await countdownTitles()).toEqual(['Alex’s birthday']);
      vi.setSystemTime(new Date('2026-11-02T05:00:00Z'));
      expect(await countdownTitles()).toEqual([]);
    } finally {
      vi.useRealTimers();
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it('retries failed dashboard ranges promptly and caches successful empty results', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    const readDay = vi.fn().mockRejectedValue(new Error('offline'));
    const agenda = { ...defaultConfiguration.moduleSettings.agenda,
      calendarPreferences: { family: { enabled: true, meals: true, color: '#456744' } } };
    const configuration = { ...defaultConfiguration, moduleSettings: { ...defaultConfiguration.moduleSettings, agenda } };
    const server = createServer(openCalendarRoute({}, () => ({ configuration, revision: 1, requiresPin: false }),
      undefined, { calendars: [{ id: 'family', label: 'Family', color: '#456744' }], readDay }));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Test server has no address.');
      const read = () => Promise.all(['week=1', 'today=0&upcoming=1', 'meals=1'].map(async (query) => {
        const response = await fetch(`http://127.0.0.1:${address.port}/api/calendars?${query}`,
          { headers: { 'X-Daylight-Calendar': '1' } });
        return await response.json() as CalendarSnapshot;
      }));
      expect(await read()).toMatchObject([
        { data: { unavailable: ['family'] } }, { upcoming: { status: 'offline' } }, { data: { unavailable: ['family'] } },
      ]);
      await read();
      expect(readDay).toHaveBeenCalledTimes(3);
      readDay.mockResolvedValue({ events: [], unavailable: [] });
      vi.setSystemTime(now.getTime() + 1000);
      expect(await read()).toMatchObject([
        { data: { unavailable: [] } }, { upcoming: { status: 'ready', events: [] } }, { data: { unavailable: [] } },
      ]);
      vi.setSystemTime(now.getTime() + 30_000);
      await read();
      expect(readDay).toHaveBeenCalledTimes(6);
    } finally {
      vi.useRealTimers();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('skips provider calls when saved settings disable travel estimates', async () => {
    const localFetch = fetch;
    const providerFetch = vi.fn();
    vi.stubGlobal('fetch', providerFetch);
    const handle = openCalendarRoute({
      ...env,
      HOMECALENDAR_GOOGLE_MAPS_KEY: 'test-key',
      HOMECALENDAR_TRAVEL_ORIGIN: '10 Example Lane',
      HOMECALENDAR_TRAVEL_CALENDARS: 'Family',
    }, () => ({
      revision: 1,
      requiresPin: false,
      configuration: {
        ...defaultConfiguration,
        moduleSettings: {
          ...defaultConfiguration.moduleSettings,
          agenda: { ...defaultConfiguration.moduleSettings.agenda, showTravelEstimates: false },
        },
      },
    }));
    const server = createServer(handle);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Test server has no address.');
      const response = await localFetch(`http://127.0.0.1:${address.port}/api/calendar-travel?event=example`, {
        headers: { 'X-Daylight-Calendar': '1' },
      });
      expect(response.status).toBe(204);
      expect(providerFetch).not.toHaveBeenCalled();
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it('keeps calendar event reads on this device', async () => {
    // With incomplete credentials any permitted read returns "unavailable"
    // without an external request. A denied read returns display settings only.
    const server = createServer(openCalendarRoute({ HOMECALENDAR_ICLOUD_CALENDARS: 'Family' }));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Test server has no address.');
      const url = `http://127.0.0.1:${address.port}/api/calendars?timeZone=America%2FNew_York`;
      const headers = { 'X-Daylight-Calendar': '1' };
      const local = await fetch(url, { headers }).then((response) => response.json()) as CalendarSnapshot;
      expect(local.data).toEqual({ status: 'ready', events: [], unavailable: [local.calendars[0].id] });
      const remote = await fetch(url, { headers: { ...headers, 'X-Forwarded-For': '192.0.2.10' } });
      expect(remote.headers.get('cache-control')).toBe('no-store');
      expect(await remote.json()).toEqual({ calendars: local.calendars, data: { status: 'wall-only' } });
      const crossOrigin = await fetch(url, { headers: { ...headers, Origin: 'http://localhost:8765' } });
      expect((await crossOrigin.json() as CalendarSnapshot).data).toEqual({ status: 'wall-only' });
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});

it('normalizes recurring wall alarms in the wall zone and isolates malformed alarms', () => {
  const input = [
    'BEGIN:VCALENDAR', 'VERSION:2.0',
    'BEGIN:VEVENT', 'UID:bins', 'DTSTART;VALUE=DATE:20261031', 'RRULE:FREQ=DAILY;COUNT=2',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P1D', 'END:VALARM', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:game', 'DTSTART:20261101T180000Z', 'DTEND:20261101T190000Z',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:bad', 'END:VALARM',
    'BEGIN:VALARM', 'ACTION:AUDIO', 'TRIGGER;RELATED=END:-PT90M', 'END:VALARM', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:meal', 'DTSTART:20261101T200000Z',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER;VALUE=DATE-TIME:20261101T150000Z', 'END:VALARM', 'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const events = readICalendar(input, 'family', calendarDay('America/New_York', now));
  expect(events).toMatchObject([
    { startsAt: '2026-11-01', endsAt: '2026-11-02', alertAt: '2026-10-31T04:00:00.000Z' },
    { alertAt: '2026-11-01T17:30:00.000Z' },
    { alertAt: '2026-11-01T15:00:00.000Z' },
  ]);
});
