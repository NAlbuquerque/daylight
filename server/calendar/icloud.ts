import { createHash } from 'node:crypto';
import { createDAVClient, type DAVCalendar } from 'tsdav';
import { readICalendar } from './ical.ts';
import type { CalendarSource } from './source.ts';

const appleURL = 'https://caldav.icloud.com/';
const palette = ['#c73976', '#226dc9', '#cf6718', '#278453', '#8057c7'];

export type ICloudEnvironment = Record<string, string | undefined>;

export function iCloudCalendar(env: ICloudEnvironment): CalendarSource | undefined {
  const username = env.HOMECALENDAR_ICLOUD_ACCOUNT?.trim();
  const password = env.HOMECALENDAR_ICLOUD_APP_PASSWORD?.trim();
  const configuredNames = env.HOMECALENDAR_ICLOUD_CALENDARS?.trim();
  if (!username && !password && !configuredNames) return undefined;

  const names = [...new Set((configuredNames || 'Family').split(',').map((name) => name.trim()).filter(Boolean))];
  const calendars = names.map((label, index) => ({
    id: `source-${createHash('sha256').update(JSON.stringify(['icloud', username, label])).digest('hex').slice(0, 24)}`,
    label,
    color: palette[index % palette.length],
  }));

  type Discovery = { client: Awaited<ReturnType<typeof createDAVClient>>; discovered: DAVCalendar[] };
  let cached: { until: number; lookup: Promise<Discovery> } | undefined;

  async function discover(): Promise<Discovery> {
    if (!username || !password) throw new Error('iCloud credentials are incomplete.');
    const client = await createDAVClient({
      serverUrl: appleURL,
      credentials: { username, password },
      authMethod: 'Basic',
      defaultAccountType: 'caldav',
      fetch: (input, init) => fetchICloud(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(12_000) }),
    });
    return { client, discovered: await client.fetchCalendars({ fetchOptions: { signal: AbortSignal.timeout(12_000) } }) };
  }

  return {
    calendars,
    async readDay(day) {
      if (!cached || cached.until <= Date.now()) {
        const lookup = discover();
        cached = { until: Date.now() + 10 * 60_000, lookup };
        void lookup.catch(() => { if (cached?.lookup === lookup) cached = undefined; });
      }
      const { lookup } = cached;
      const { client, discovered } = await lookup;
      const signal = AbortSignal.timeout(12_000);
      const results = await Promise.allSettled(calendars.map(async ({ id, label }) => {
        const matches = discovered.filter((calendar) => calendar.displayName === label);
        if (matches.length !== 1) return undefined;
        const objects = await client.fetchCalendarObjects({
          calendar: matches[0],
          timeRange: { start: day.queryStart.toISOString(), end: day.queryEnd.toISOString() },
          useMultiGet: false,
          fetchOptions: { signal },
        }).catch((error: unknown) => {
          if (cached?.lookup === lookup) cached = undefined;
          throw error;
        });
        return objects.flatMap(({ data }) => {
          if (typeof data !== 'string') throw new Error('Missing iCalendar data.');
          return readICalendar(data, id, day);
        });
      }));
      return {
        events: results.flatMap((result) => result.status === 'fulfilled' ? result.value ?? [] : []),
        unavailable: calendars.filter((_, index) => {
          const result = results[index];
          return result.status === 'rejected' || result.value === undefined;
        }).map(({ id }) => id),
      };
    },
  };
}

// iCloud discovery can direct clients to an account-specific CalDAV host.
async function fetchICloud(input: Parameters<typeof fetch>[0], init: RequestInit): Promise<Response> {
  const method = init.method ?? 'GET';
  if (!['GET', 'PROPFIND', 'REPORT'].includes(method)) throw new Error('iCloud Calendar access is read-only.');
  let url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  for (let hop = 0; hop < 5; hop++) {
    if (url.protocol !== 'https:' || url.port || url.username || url.password
      || !/^(?:p\d{2,3}-)?caldav\.icloud\.com$/.test(url.hostname)) {
      throw new Error('Unexpected iCloud Calendar host.');
    }
    const response = await fetch(url, { ...init, redirect: 'manual' });
    const location = response.headers.get('location');
    if (init.redirect === 'manual' || !location || ![301, 302, 303, 307, 308].includes(response.status)) return response;
    await response.body?.cancel();
    if (init.redirect === 'error') break;
    const redirected = new URL(location, url);
    // Keep DAV methods on iCloud redirects. A 303 explicitly asks for a GET.
    if (response.status === 303) init = { ...init, method: 'GET', body: undefined };
    url = redirected;
  }
  throw new Error('Unexpected iCloud Calendar redirect.');
}
