import type { AlertModes } from './reminders.ts';
import { parseProfiles } from './family.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { calendarPreference, countdownCalendarMode, type CalendarInfo } from '../../src/modules/today/events.ts';
import { countdownCalendarModes, persistentAlertModes, type CalendarPreference, type CalendarOption, type CalendarSettingsSnapshot } from '../../src/modules/today/settings.ts';
import type { openLayout } from '../layout.ts';
import { onThisDevice, sameDaylightOrigin } from '../device-access.ts';
import { iCloudConnection, type ICloudEnvironment } from './icloud.ts';
import { openCalendarRoute } from './route.ts';

const reminderPath = '/api/calendar-reminders';
const familyPath = '/api/family';
const settingsPath = '/api/calendar-settings';
export function handlesCalendar(path?: string) {
  return path === reminderPath || path === familyPath || path === settingsPath || path === '/api/calendars' || path === '/api/calendar-travel';
}

type CalendarSelection = Pick<CalendarOption, 'id' | 'showInCalendar' | 'countdown' | 'meals' | 'school' | 'persistentAlerts'>;

function isSelection(value: unknown): value is CalendarSelection {
  if (!value || typeof value !== 'object') return false;
  const { id, showInCalendar, countdown, meals, school, persistentAlerts } = value as CalendarSelection;
  return typeof id === 'string' && /^source-[0-9a-f]{24}$/.test(id)
    && (persistentAlerts === undefined || persistentAlertModes.includes(persistentAlerts))
    && (school === undefined || typeof school === 'boolean')
    && (meals === undefined || typeof meals === 'boolean')
    && typeof showInCalendar === 'boolean' && countdownCalendarModes.includes(countdown);
}

export function openCalendarIntegration(env: ICloudEnvironment, layout: ReturnType<typeof openLayout>) {
  const connection = iCloudConnection(env);
  layout.initializeFamily(connection?.account);
  const legacyCountdown = env.HOMECALENDAR_COUNTDOWN_CALENDAR?.trim();
  let live: { key: string; handle: ReturnType<typeof openCalendarRoute> } | undefined;

  function connectedNames() {
    if (!connection) return [];
    return layout.calendarSources(connection.account) ?? connection.initialNames;
  }

  function alertModes(): AlertModes {
    const settings = layout.snapshot().configuration.moduleSettings.agenda;
    const modes: AlertModes = new Map();
    for (const calendar of connection?.describe(connectedNames()) ?? []) {
      const preference = calendarPreference(calendar, settings);
      if (preference.enabled && preference.persistentAlerts && preference.persistentAlerts !== 'off') {
        modes.set(calendar.id, preference.persistentAlerts);
      }
    }
    return modes;
  }
  layout.reminders.restrict(alertModes());

  type Discovery = { calendars: CalendarInfo[]; available: boolean };
  async function discover(refresh: boolean): Promise<Discovery> {
    if (!connection?.configured) return { calendars: [], available: false };
    try {
      return { calendars: await connection.findCalendars(refresh), available: true };
    } catch {
      return { calendars: [], available: false };
    }
  }

  function snapshot(discovery: Discovery): CalendarSettingsSnapshot {
    const { revision, configuration } = layout.snapshot();
    const connected = connection?.describe(connectedNames()) ?? [];
    const options = new Map(discovery.calendars.map((calendar) => [calendar.id, calendar]));
    const connectedIds = new Set(connected.map(({ id }) => id));
    for (const calendar of connected) options.set(calendar.id, calendar);
    const calendars = [...options.values()].map((calendar) => {
      const { id, label } = calendar;
      const isConnected = connectedIds.has(id);
      const preference = calendarPreference(calendar, configuration.moduleSettings.agenda);
      return {
        id, label, connected: isConnected,
        persistentAlerts: isConnected ? preference.persistentAlerts ?? 'off' : 'off',
        school: isConnected && !!preference.school,
        meals: isConnected && !!preference.meals,
        showInCalendar: isConnected && preference.enabled,
        countdown: isConnected ? countdownCalendarMode(preference, label === legacyCountdown) : 'off' as const,
      };
    });
    return { revision, configured: connection?.configured ?? false, available: discovery.available, calendars };
  }

  async function manage(request: IncomingMessage, response: ServerResponse) {
    const family = request.url?.split('?')[0] === familyPath;
    function send(status: number, body: unknown) {
      response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      });
      response.end(JSON.stringify(body));
    }

    if (!layout.unlocked(request)) return send(401, { error: 'Unlock Daylight to continue.' });
    if (request.method === 'GET') {
      if (request.headers.origin && !sameDaylightOrigin(request)) {
        return send(403, { error: 'Open settings from the same Daylight address.' });
      }
      if (family) return send(200, layout.familySnapshot());
      const discovery = await discover(true);
      if (!layout.unlocked(request)) return send(401, { error: 'Unlock Daylight to continue.' });
      return send(200, snapshot(discovery));
    }
    if (request.method !== 'PUT') {
      response.setHeader('Allow', 'GET, PUT');
      return send(405, { error: 'Method unavailable.' });
    }
    if (!sameDaylightOrigin(request)) return send(403, { error: 'Open settings from the same Daylight address.' });
    if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
      return send(415, { error: 'Expected JSON settings.' });
    }
    let body = '';
    let payload: { revision?: unknown; calendars?: unknown; profiles?: unknown };
    try {
      for await (const chunk of request.setEncoding('utf8').iterator({ destroyOnReturn: false })) {
        body += chunk;
        if (body.length > (family ? 224 * 1024 : 8192)) {
          request.resume();
          return send(413, { error: 'Settings are too large.' });
        }
      }
      payload = JSON.parse(body);
      if (!payload || typeof payload !== 'object') return send(400, { error: 'Invalid settings.' });
    } catch {
      return send(400, { error: 'Invalid settings.' });
    }

    const { revision, calendars } = payload;
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) {
      return send(400, { error: 'Invalid settings revision.' });
    }
    if (family) {
      if (!layout.unlocked(request)) return send(401, { error: 'Unlock Daylight to continue.' });
      const profiles = parseProfiles(payload.profiles);
      if (!profiles) return send(400, { error: 'Check each name, photo and email. Use a different email for each person.' });
      if (!layout.saveFamily(profiles, revision)) {
        return send(409, { error: 'Family changed on another screen. Review the latest profiles and try again.', latest: layout.familySnapshot() });
      }
      return send(200, layout.familySnapshot());
    }
    if (!connection?.configured) return send(409, { error: 'Set up the iCloud connection on the Pi first.' });
    if (payload.profiles !== undefined) return send(400, { error: 'Reload Daylight and edit profiles under Settings → Family.' });
    if (!Array.isArray(calendars) || !calendars.every(isSelection)
      || new Set(calendars.map(({ id }) => id)).size !== calendars.length) {
      return send(400, { error: 'Invalid settings.' });
    }

    const discovery = await discover(false);
    if (!layout.unlocked(request)) return send(401, { error: 'Unlock Daylight to continue.' });
    const current = layout.snapshot();
    function conflict() {
      send(409, { error: 'Settings changed on another screen. Review the latest values and try again.', latest: snapshot(discovery) });
    }
    if (revision !== current.revision) return conflict();

    const connected = connection.describe(connectedNames());
    const choices = new Map([...discovery.calendars, ...connected].map((calendar) => [calendar.id, calendar]));
    const names: string[] = [];
    const preferences: Record<string, CalendarPreference> = {};
    const agenda = current.configuration.moduleSettings.agenda;
    for (const selection of calendars) {
      const calendar = choices.get(selection.id);
      if (!calendar) {
        return send(422, { error: 'A selected calendar is unavailable. Find calendars again and retry.' });
      }
      names.push(calendar.label);
      preferences[calendar.id] = {
        ...calendarPreference(calendar, agenda),
        enabled: selection.showInCalendar,
        countdown: selection.countdown,
        persistentAlerts: selection.persistentAlerts ?? agenda.calendarPreferences?.[calendar.id]?.persistentAlerts,
        school: selection.school ?? agenda.calendarPreferences?.[calendar.id]?.school,
        meals: selection.meals ?? agenda.calendarPreferences?.[calendar.id]?.meals,
      };
    }

    for (const { id } of connected) {
      const previous = agenda.calendarPreferences?.[id];
      if (!preferences[id] && (previous?.meals || previous?.school)) preferences[id] = { ...previous, meals: false, school: false };
    }
    if (Object.values(preferences).filter(item => item.school).length > 1) {
      return send(400, { error: 'Choose one school calendar.' });
    }
    if (!layout.saveCalendarSettings(connection.account, names, preferences, revision)) return conflict();
    layout.reminders.restrict(alertModes());
    return send(200, snapshot(discovery));
  }

  return async (request: IncomingMessage, response: ServerResponse) => {
    const path = request.url?.split('?')[0];
    if (path === reminderPath) {
      response.setHeader('Cache-Control', 'no-store');
      if (request.method !== 'POST') return response.writeHead(405, { Allow: 'POST' }).end();
      if (!onThisDevice(request, 'x-daylight-calendar') || !sameDaylightOrigin(request)) return response.writeHead(403).end();
      const id = new URLSearchParams(request.url?.split('?')[1]).get('id');
      if (!id || !/^[a-f0-9]{64}$/.test(id)) return response.writeHead(400).end();
      try {
        layout.reminders.dismiss(id);
        response.writeHead(204).end();
      } catch {
        response.writeHead(503).end();
      }
      return;
    }
    if (path === settingsPath || path === familyPath) {
      try {
        return await manage(request, response);
      } catch {
        response.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        response.end(JSON.stringify({ error: 'Settings are unavailable.' }));
        return;
      }
    }
    if (!onThisDevice(request, 'x-daylight-calendar') && !layout.unlocked(request)
      && request.url?.split('?')[0] === '/api/calendars' && request.method === 'GET' && connection) {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify({ calendars: [], data: { status: 'wall-only' } }));
      return;
    }
    const names = connectedNames();
    const key = JSON.stringify(names);
    if (!live || live.key !== key) {
      live = { key, handle: openCalendarRoute(env, layout.snapshot, layout.activity, connection?.source(names),
        () => layout.familySnapshot().profiles, { store: layout.reminders, alertModes }) };
    }
    try {
      return await live.handle(request, response);
    } catch {
      response.writeHead(503).end();
    }
  };
}
