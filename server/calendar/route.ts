import type { AlertModes, ReminderStore } from './reminders.ts';
import { familyMatches } from './family.ts';
import type { FamilyProfile } from '../../src/modules/today/settings.ts';
import { Temporal } from 'temporal-polyfill';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { LayoutSnapshot } from '../../src/domain/dashboard.ts';
import { classifyCountdownEvent } from '../../src/modules/countdown/eventTypes.ts';
import { countdownWindow } from '../../src/modules/countdown/timing.ts';
import { nextTravelEvent } from '../../src/modules/today/travel.ts';
import { calendarPreference, countdownCalendarMode, upcomingDays, upcomingEventLimit, visibleTodayEvents, type CalendarSnapshot, type TodayData, type UpcomingData, type UpcomingEvent, type WeekAhead } from '../../src/modules/today/events.ts';
import { defaultTodaySettings } from '../../src/modules/today/settings.ts';
import { iCloudCalendar, type ICloudEnvironment } from './icloud.ts';
import type { ModuleActivity } from '../activity.ts';
import { estimateDrive } from './google-routes.ts';
import { calendarDay } from './source.ts';
import { onThisDevice } from '../device-access.ts';

// Keep sharing an in-flight read, but let the dashboard's first retry reach
// the provider when a failed read returned nothing usable.
function cacheRead<T>(key: string, result: Promise<T>, lifetime: number, failed: (value: T) => boolean) {
  const entry = { key, result, until: Infinity };
  void result.then((value) => {
    entry.until = Date.now() + (failed(value) ? 1_000 : lifetime);
  }, () => { entry.until = 0; });
  return entry;
}

function missingEvents(data: TodayData) {
  return data.status !== 'ready' || (!!data.unavailable?.length && !data.events.length);
}

export function openCalendarRoute(env: ICloudEnvironment, readLayout?: () => LayoutSnapshot, activity?: ModuleActivity, source = iCloudCalendar(env), profiles: () => FamilyProfile[] = () => [],
  reminders?: { store: ReminderStore; alertModes: () => AlertModes }) {
  const sources = source ? [source] : [];
  const countdownName = env.HOMECALENDAR_COUNTDOWN_CALENDAR?.trim();
  const calendars = sources.flatMap((source) => source.calendars).map((calendar) =>
    calendar.label === countdownName ? { ...calendar, dedicatedCountdown: true } : calendar);
  const key = env.HOMECALENDAR_GOOGLE_MAPS_KEY?.trim();
  const origin = env.HOMECALENDAR_TRAVEL_ORIGIN?.trim();
  const approvedNames = new Set(env.HOMECALENDAR_TRAVEL_CALENDARS?.split(',').map((name) => name.trim()));
  const travelCalendars = key && origin && readLayout
    ? calendars.filter(({ label }) => approvedNames.has(label)).map(({ id }) => id)
    : [];
  const buffer = Number(env.HOMECALENDAR_TRAVEL_BUFFER_MINUTES?.trim() || '10');
  const bufferMinutes = Number.isInteger(buffer) && buffer >= 0 && buffer <= 60 ? buffer : 10;
  let nextRouteRequest = 0;
  type Agenda = { data: TodayData; week?: WeekAhead; modes?: string };
  let cached: { key: string; until: number; result: Promise<Agenda> } | undefined;

  let mealsCache: { key: string; until: number; result: Promise<TodayData> } | undefined;
  const rangeCache = new Map<string, { until: number; result: Promise<TodayData> }>();
  type UpcomingWindow = { entries: { event: UpcomingEvent; deadline: number; expiresAt: number }[]; partial: boolean };
  let upcomingCache: { key: string; until: number; result: Promise<UpcomingWindow> } | undefined;

  function visibleIds() {
    const settings = readLayout?.().configuration.moduleSettings.agenda ?? defaultTodaySettings;
    return new Set(calendars.filter((calendar) => calendarPreference(calendar, settings).enabled).map(({ id }) => id));
  }

  async function load(day: ReturnType<typeof calendarDay>, selected: ReadonlySet<string>): Promise<TodayData> {
    const results = await Promise.all(sources.map(async (source) => {
      try {
        return await source.readDay(day, selected);
      } catch {
        return { events: [], unavailable: source.calendars.filter(({ id }) => selected.has(id)).map(({ id }) => id) };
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
    const hasIssue = calendars.some((calendar) => {
      if (!data.unavailable?.includes(calendar.id)) return false;
      if (!settings) return true;
      const preference = calendarPreference(calendar, settings);
      return preference.enabled || preference.school || countdownCalendarMode(preference, calendar.dedicatedCountdown) !== 'off';
    });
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

  // The dashboard needs today plus seven future days. Split one provider range
  // at local midnight so multi-day events already underway only appear today.
  function readAgenda(day: ReturnType<typeof calendarDay>, now: Date) {
    const visible = visibleIds();
    const config = readLayout?.().configuration;
    const schoolId = config?.modules.some(module => module.id === 'agenda' && module.enabled)
      ? calendars.find(({ id }) => config.moduleSettings.agenda.calendarPreferences?.[id]?.school)?.id : undefined;
    const selected = new Set(visible);
    if (schoolId) selected.add(schoolId);
    const modes: AlertModes = reminders?.alertModes() ?? new Map();
    const signature = JSON.stringify([...modes]);
    const key = `${day.timeZone}/${day.date}/${[...visible].join(',')}/${schoolId ?? ''}/${signature}`;
    if (cached?.key === key && cached.until > now.getTime()) return cached.result;
    const range = calendarDay(day.timeZone, now, 0, 8);
    const tomorrow = Temporal.PlainDate.from(day.date).add({ days: 1 }).toString();
    const result = load(range, selected).then((data): Agenda => {
      if (data.status !== 'ready') return { data };
      // An older in-flight read cannot restore alerts after a source or setting change.
      if (reminders && cached?.result === result && signature === JSON.stringify([...reminders.alertModes()])) {
        reminders.store.reconcile(modes, range, data.events, data.unavailable ?? []);
      }
      const school = schoolId ? { id: schoolId, events: data.events
        .filter(event => event.calendar === schoolId && event.allDay)
        .map(({ startsAt, title }) => ({ startsAt, title })) } : undefined;
      const today = [];
      const future = [];
      for (const event of data.events) {
        if (!visible.has(event.calendar)) continue;
        const isToday = event.allDay ? event.startsAt < tomorrow : Date.parse(event.startsAt) < day.end.getTime();
        if (isToday) today.push(event);
        else future.push(event);
      }
      return {
        modes: signature,
        data: recordCalendarHealth({ ...data, events: today }),
        week: { school, fromDate: tomorrow, events: future, unavailable: data.unavailable },
      };
    });
    cached = cacheRead(key, result, 60_000, ({ data, week }) => missingEvents(data) && !week?.events.length);
    return result;
  }

  async function readUpcoming(day: ReturnType<typeof calendarDay>, now: Date): Promise<UpcomingData> {
    const settings = readLayout?.().configuration.moduleSettings.agenda ?? defaultTodaySettings;
    const modes = new Map(calendars.map((calendar) => [
      calendar.id, countdownCalendarMode(calendarPreference(calendar, settings), calendar.dedicatedCountdown),
    ]));
    const cacheKey = `${day.timeZone}/${day.date}/${[...modes.values()].join(',')}`;
    if (upcomingCache?.key !== cacheKey || upcomingCache.until <= Date.now()) {
      const window = calendarDay(day.timeZone, now, 0, upcomingDays + 1);
      const selected = new Set(calendars.filter(({ id }) => modes.get(id) !== 'off').map(({ id }) => id));
      const result = load(window, selected).then((data): UpcomingWindow => {
        if (data.status !== 'ready') return { entries: [], partial: true };
        const entries = data.events.flatMap((event) => {
          const mode = modes.get(event.calendar);
          if (!mode || mode === 'off') return [];
          const dedicated = mode === 'all';
          const countdown = classifyCountdownEvent(event.title, dedicated);
          if (!countdown) return [];
          const timing = countdownWindow(event.startsAt, day.timeZone, countdown.eventType);
          if (!(timing.expiresAt > now.getTime())) return [];
          return [{ event: { id: event.id, calendar: event.calendar, ...countdown, dedicated, startsAt: event.startsAt }, ...timing }];
        }).sort((a, b) => a.deadline - b.deadline);
        return { entries, partial: !!data.unavailable?.some((id) => modes.get(id) !== 'off') };
      }).catch((): UpcomingWindow => ({ entries: [], partial: true }));
      upcomingCache = cacheRead(cacheKey, result, 5 * 60_000, ({ entries, partial }) => partial && !entries.length);
    }

    const { entries, partial } = await upcomingCache.result;
    const counts = new Map<string, number>();
    const events = entries.flatMap(({ event, expiresAt }) => {
      if (expiresAt <= now.getTime()) return [];
      const count = counts.get(event.calendar) ?? 0;
      if (count >= upcomingEventLimit) return [];
      counts.set(event.calendar, count + 1);
      return [event];
    });
    return events.length || !partial ? { status: 'ready', events } : { status: 'offline' };
  }

  async function handleTravel(request: IncomingMessage, response: ServerResponse) {
    if (!onThisDevice(request, 'x-daylight-calendar') || !key || !origin || !readLayout || !travelCalendars.length) {
      response.writeHead(204).end();
      return;
    }

    const { configuration } = readLayout();
    if (configuration.moduleSettings.agenda.showTravelEstimates === false
      || !configuration.modules.some(({ id, enabled }) => id === 'agenda' && enabled)) {
      response.writeHead(204).end();
      return;
    }

    const now = new Date();
    const { data } = await readAgenda(calendarDay(configuration.regionalPreferences.timeZone, now), now);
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

    function send(data: TodayData, eligible?: string[], upcoming?: UpcomingData, week?: WeekAhead, modes?: string) {
      const events = data.status === 'ready' ? [...data.events, ...week?.events ?? []] : [];
      const family = events.length ? familyMatches(events, profiles()) : undefined;
      const pending = week && reminders && modes === JSON.stringify([...reminders.alertModes()])
        ? reminders.store.list() : undefined;
      response.end(JSON.stringify({ calendars, data, family, travelCalendars: eligible, upcoming, week,
        reminders: pending?.length ? pending : undefined } satisfies CalendarSnapshot));
    }

    if (sources.length === 0) return send({ status: 'demo' });
    if (!onThisDevice(request, 'x-daylight-calendar')) return send({ status: 'wall-only' });

    const now = new Date();
    const query = new URLSearchParams(request.url?.split('?')[1]);
    let day: ReturnType<typeof calendarDay>;
    try {
      day = calendarDay(query.get('timeZone') || 'UTC', now);
      if (query.get('meals') === '1') {
        const settings = readLayout?.().configuration.moduleSettings.agenda;
        const selected = calendars.filter(({ id }) => settings?.calendarPreferences?.[id]?.meals);
        const ids = new Set(selected.map(({ id }) => id));
        const key = `${day.timeZone}/${day.date}/${[...ids].join(',')}`;
        if (mealsCache?.key !== key || mealsCache.until <= now.getTime()) {
          const result = load(calendarDay(day.timeZone, now, 0, 7), ids);
          mealsCache = cacheRead(key, result, 5 * 60_000, missingEvents);
        }
        const data = await mealsCache.result;
        response.end(JSON.stringify({ calendars: selected, data } satisfies CalendarSnapshot));
        return;
      }
      const month = query.get('month');
      const weekOf = query.get('weekOf');
      if (month !== null || weekOf !== null) {
        if (month !== null && !/^\d{4}-\d{2}$/.test(month)) throw new RangeError('Invalid month.');
        if (weekOf !== null && !/^\d{4}-\d{2}-\d{2}$/.test(weekOf)) throw new RangeError('Invalid week.');
        const first = Temporal.PlainDate.from(weekOf ?? `${month}-01`);
        const length = weekOf !== null ? 7 : first.daysInMonth;
        const selected = visibleIds();
        const cacheKey = `${day.timeZone}/${first}/${length}/${[...selected].join(',')}`;
        let cachedRange = rangeCache.get(cacheKey);
        if (!cachedRange || cachedRange.until <= now.getTime()) {
          for (const [key, { until }] of rangeCache) if (until <= now.getTime()) rangeCache.delete(key);
          const offset = Temporal.PlainDate.from(day.date).until(first).days;
          const range = calendarDay(day.timeZone, now, offset, length);
          const result = load({ ...range, includeOngoing: true }, selected);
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

    const includeWeek = query.get('week') === '1';
    const [agenda, upcoming] = await Promise.all([
      includeWeek || query.get('today') !== '0' ? readAgenda(day, now) : undefined,
      query.get('upcoming') === '1' ? readUpcoming(day, now) : undefined,
    ]);
    send(agenda?.data ?? { status: 'ready', events: [] }, travelCalendars.length ? travelCalendars : undefined,
      upcoming, includeWeek ? agenda?.week : undefined, agenda?.modes);
  };
}
