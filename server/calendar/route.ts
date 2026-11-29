import type { IncomingMessage, ServerResponse } from 'node:http';
import type { LayoutSnapshot } from '../../src/domain/dashboard.ts';
import { nextTravelEvent } from '../../src/modules/today/travel.ts';
import { visibleTodayEvents, type CalendarSnapshot, type TodayData } from '../../src/modules/today/events.ts';
import { iCloudCalendar, type ICloudEnvironment } from './icloud.ts';
import { estimateDrive } from './google-routes.ts';
import { calendarDay } from './source.ts';

function onThisDevice(request: IncomingMessage) {
  const host = request.headers.host ?? '';
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '')
    && /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)
    && (!request.headers.origin || request.headers.origin === `http://${host}`)
    && (!request.headers['sec-fetch-site'] || request.headers['sec-fetch-site'] === 'same-origin')
    && !request.headers.forwarded && !request.headers['x-forwarded-for']
    && request.headers['x-daylight-calendar'] === '1';
}

export function openCalendarRoute(env: ICloudEnvironment, readLayout?: () => LayoutSnapshot) {
  const sources = [iCloudCalendar(env)].filter((source) => source !== undefined);
  const calendars = sources.flatMap((source) => source.calendars);
  const key = env.HOMECALENDAR_GOOGLE_MAPS_KEY?.trim();
  const origin = env.HOMECALENDAR_TRAVEL_ORIGIN?.trim();
  const approvedNames = new Set(env.HOMECALENDAR_TRAVEL_CALENDARS?.split(',').map((name) => name.trim()));
  const travelCalendars = key && origin && readLayout
    ? calendars.filter(({ label }) => approvedNames.has(label)).map(({ id }) => id)
    : [];
  const buffer = Number(env.HOMECALENDAR_TRAVEL_BUFFER_MINUTES?.trim() || '10');
  const bufferMinutes = Number.isInteger(buffer) && buffer >= 0 && buffer <= 60 ? buffer : 10;
  let nextRouteRequest = 0;
  let cached: { key: string; until: number; result: Promise<TodayData> } | undefined;

  async function load(day: ReturnType<typeof calendarDay>): Promise<TodayData> {
    const results = await Promise.all(sources.map(async (source) => {
      try {
        return await source.readDay(day);
      } catch {
        return { events: [], unavailable: source.calendars.map(({ id }) => id) };
      }
    }));
    const unavailable = results.flatMap((result) => result.unavailable);
    const events = results.flatMap((result) => result.events);
    const unique = [...new Map(events.map((event) => [event.id, event])).values()];
    unique.sort((a, b) => Number(!!b.allDay) - Number(!!a.allDay) || a.startsAt.localeCompare(b.startsAt));
    return { status: 'ready', events: unique, unavailable };
  }

  function readDay(day: ReturnType<typeof calendarDay>) {
    const dayKey = `${day.timeZone}/${day.date}`;
    if (!cached || cached.until <= Date.now() || cached.key !== dayKey) {
      cached = { key: dayKey, until: Date.now() + 60_000, result: load(day) };
    }
    return cached.result;
  }

  async function handleTravel(request: IncomingMessage, response: ServerResponse) {
    if (!onThisDevice(request) || !key || !origin || !readLayout || !travelCalendars.length) {
      response.writeHead(204).end();
      return;
    }

    const { configuration } = readLayout();
    if (configuration.moduleSettings.agenda.showTravelEstimates === false
      || !configuration.modules.some(({ id, enabled }) => id === 'agenda' && enabled)) {
      response.writeHead(204).end();
      return;
    }

    const data = await readDay(calendarDay(configuration.regionalPreferences.timeZone));
    const event = data.status === 'ready'
      ? nextTravelEvent(visibleTodayEvents(data.events, configuration.moduleSettings.agenda, calendars), travelCalendars, Date.now())
      : undefined;
    const requestedEvent = new URLSearchParams(request.url?.split('?')[1]).get('event');
    if (!event || event.id !== requestedEvent) {
      response.writeHead(204).end();
      return;
    }

    if (nextRouteRequest > Date.now()) {
      response.writeHead(429, { 'Retry-After': '60' }).end();
      return;
    }
    nextRouteRequest = Date.now() + 60_000;
    const estimate = await estimateDrive(key, origin, event, bufferMinutes).catch(() => null);
    if (estimate) response.end(JSON.stringify(estimate));
    else response.writeHead(204).end();
  }

  return async function handleCalendar(request: IncomingMessage, response: ServerResponse) {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' }).end();
      return;
    }
    if (request.url?.split('?')[0] === '/api/calendar-travel') {
      try {
        return await handleTravel(request, response);
      } catch {
        response.writeHead(503).end();
        return;
      }
    }

    function send(data: TodayData, eligible?: string[]) {
      response.end(JSON.stringify({ calendars, data, travelCalendars: eligible } satisfies CalendarSnapshot));
    }

    if (sources.length === 0) return send({ status: 'demo' });
    if (!onThisDevice(request)) return send({ status: 'wall-only' });

    let day: ReturnType<typeof calendarDay>;
    try {
      const query = new URLSearchParams(request.url?.split('?')[1]);
      day = calendarDay(query.get('timeZone') || 'UTC');
    } catch {
      response.writeHead(400).end();
      return;
    }

    send(await readDay(day), travelCalendars.length ? travelCalendars : undefined);
  };
}
