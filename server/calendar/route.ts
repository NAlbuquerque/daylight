import { Temporal } from 'temporal-polyfill';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { LayoutSnapshot } from '../../src/domain/dashboard.ts';
import { classifyCountdownEvent } from '../../src/modules/countdown/eventTypes.ts';
import { nextTravelEvent } from '../../src/modules/today/travel.ts';
import { calendarPreference, upcomingDays, upcomingEventLimit, visibleTodayEvents, type CalendarSnapshot, type TodayData, type UpcomingData, type WeekAhead } from '../../src/modules/today/events.ts';
import { iCloudCalendar, type ICloudEnvironment } from './icloud.ts';
import type { ModuleActivity } from '../activity.ts';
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

export function openCalendarRoute(env: ICloudEnvironment, readLayout?: () => LayoutSnapshot, activity?: ModuleActivity) {
  const sources = [iCloudCalendar(env)].filter((source) => source !== undefined);
  const calendars = sources.flatMap((source) => source.calendars);
  const key = env.HOMECALENDAR_GOOGLE_MAPS_KEY?.trim();
  const origin = env.HOMECALENDAR_TRAVEL_ORIGIN?.trim();
  const approvedNames = new Set(env.HOMECALENDAR_TRAVEL_CALENDARS?.split(',').map((name) => name.trim()));
  const travelCalendars = key && origin && readLayout
    ? calendars.filter(({ label }) => approvedNames.has(label)).map(({ id }) => id)
    : [];
  const countdownName = env.HOMECALENDAR_COUNTDOWN_CALENDAR?.trim();
  const countdownCalendars = new Set(calendars.filter(({ label }) => label === countdownName).map(({ id }) => id));
  const buffer = Number(env.HOMECALENDAR_TRAVEL_BUFFER_MINUTES?.trim() || '10');
  const bufferMinutes = Number.isInteger(buffer) && buffer >= 0 && buffer <= 60 ? buffer : 10;
  let nextRouteRequest = 0;
  let cached: { key: string; until: number; result: Promise<TodayData> } | undefined;

  const rangeCache = new Map<string, { until: number; result: Promise<TodayData> }>();
  let weekCache: { key: string; until: number; result: Promise<WeekAhead | undefined> } | undefined;
  let upcomingCache: { key: string; until: number; result: Promise<UpcomingData> } | undefined;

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

  let lastCalendarIssue: boolean | undefined;

  function recordCalendarHealth(data: TodayData) {
    if (!activity || data.status !== 'ready') return data;
    const settings = readLayout?.().configuration.moduleSettings.agenda;
    const hasIssue = calendars.some((calendar) => data.unavailable?.includes(calendar.id)
      && (!settings || calendarPreference(calendar, settings).enabled));
    if (lastCalendarIssue === hasIssue) return data;
    const logger = activity.logger('agenda');
    try {
      if (hasIssue) {
        const message = 'Some configured calendars are unavailable.';
        logger.log('warning', message);
        logger.push(message, 'permanent', 'calendar-unavailable');
      } else {
        logger.resolve('calendar-unavailable');
        if (lastCalendarIssue === true) logger.log('info', 'Calendar access restored.');
      }
      lastCalendarIssue = hasIssue;
    } catch {
      console.error('Daylight could not record calendar activity.');
    }
    return data;
  }

  function readDay(day: ReturnType<typeof calendarDay>) {
    const dayKey = `${day.timeZone}/${day.date}`;
    if (!cached || cached.until <= Date.now() || cached.key !== dayKey) {
      cached = { key: dayKey, until: Date.now() + 60_000, result: load(day).then(recordCalendarHealth) };
    }
    return cached.result;
  }

  function readWeek(day: ReturnType<typeof calendarDay>, now: Date) {
    const cacheKey = `${day.timeZone}/${day.date}`;
    if (weekCache?.key === cacheKey && weekCache.until > Date.now()) return weekCache.result;

    const window = calendarDay(day.timeZone, now, 1, 7);
    const result = load(window).then((data) => data.status === 'ready'
      ? { fromDate: window.date, events: data.events, unavailable: data.unavailable }
      : undefined).catch(() => undefined);
    weekCache = { key: cacheKey, until: Date.now() + 60_000, result };
    return result;
  }

  function readUpcoming(day: ReturnType<typeof calendarDay>, now: Date) {
    const cacheKey = `${day.timeZone}/${day.date}`;
    if (upcomingCache?.key === cacheKey && upcomingCache.until > Date.now()) return upcomingCache.result;

    const window = calendarDay(day.timeZone, now, 1, upcomingDays);
    const today = Temporal.PlainDate.from(day.date);
    const result = load(window).then((data): UpcomingData => {
      if (data.status !== 'ready') return { status: 'offline' };
      const events = data.events.flatMap((event) => {
        if (!event.allDay && Date.parse(event.startsAt) < window.start.getTime()) return [];
        const dedicated = countdownCalendars.has(event.calendar);
        const countdown = classifyCountdownEvent(event.title, dedicated);
        if (!countdown) return [];
        const date = event.allDay ? Temporal.PlainDate.from(event.startsAt)
          : Temporal.Instant.from(event.startsAt).toZonedDateTimeISO(day.timeZone).toPlainDate();
        return [{ id: event.id, calendar: event.calendar, ...countdown, dedicated, startsAt: event.startsAt, days: today.until(date).days }];
      }).sort((a, b) => a.days - b.days || a.startsAt.localeCompare(b.startsAt));
      const counts = new Map<string, number>();
      const candidates = events.filter(({ calendar }) => {
        const count = counts.get(calendar) ?? 0;
        if (count >= upcomingEventLimit) return false;
        counts.set(calendar, count + 1);
        return true;
      });
      return candidates.length || !data.unavailable?.length
        ? { status: 'ready', events: candidates } : { status: 'offline' };
    }).catch((): UpcomingData => ({ status: 'offline' }));
    upcomingCache = { key: cacheKey, until: Date.now() + 5 * 60_000, result };
    return result;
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

    function send(data: TodayData, eligible?: string[], upcoming?: UpcomingData, week?: WeekAhead) {
      response.end(JSON.stringify({ calendars, data, travelCalendars: eligible, upcoming, week } satisfies CalendarSnapshot));
    }

    if (sources.length === 0) return send({ status: 'demo' });
    if (!onThisDevice(request)) return send({ status: 'wall-only' });

    const now = new Date();
    const query = new URLSearchParams(request.url?.split('?')[1]);
    let day: ReturnType<typeof calendarDay>;
    try {
      day = calendarDay(query.get('timeZone') || 'UTC', now);
      const month = query.get('month');
      const weekOf = query.get('weekOf');
      if (month !== null || weekOf !== null) {
        if (month !== null && !/^\d{4}-\d{2}$/.test(month)) throw new RangeError('Invalid month.');
        if (weekOf !== null && !/^\d{4}-\d{2}-\d{2}$/.test(weekOf)) throw new RangeError('Invalid week.');
        const first = Temporal.PlainDate.from(weekOf ?? `${month}-01`);
        const length = weekOf !== null ? 7 : first.daysInMonth;
        const cacheKey = `${day.timeZone}/${first}/${length}`;
        let cachedRange = rangeCache.get(cacheKey);
        if (!cachedRange || cachedRange.until <= now.getTime()) {
          for (const [key, { until }] of rangeCache) if (until <= now.getTime()) rangeCache.delete(key);
          const offset = Temporal.PlainDate.from(day.date).until(first).days;
          const range = calendarDay(day.timeZone, now, offset, length);
          const result = load({ ...range, includeOngoing: true });
          cachedRange = { until: now.getTime() + 60_000, result };
          rangeCache.set(cacheKey, cachedRange);
          if (rangeCache.size > 12) rangeCache.delete(rangeCache.keys().next().value!);
        }
        return send(await cachedRange.result);
      }
    } catch {
      response.writeHead(400).end();
      return;
    }

    const [data, upcoming, week] = await Promise.all([
      readDay(day),
      query.get('upcoming') === '1' ? readUpcoming(day, now) : undefined,
      query.get('week') === '1' ? readWeek(day, now) : undefined,
    ]);
    send(data, travelCalendars.length ? travelCalendars : undefined, upcoming, week);
  };
}
