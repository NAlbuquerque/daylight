import { createHash } from 'node:crypto';
import { createDAVClient, type DAVCalendar } from 'tsdav';
import { readICalendar } from './ical.ts';
import type { CalendarDay, CalendarSource } from './source.ts';

const appleURL = 'https://caldav.icloud.com/';
const palette = ['#c73976', '#226dc9', '#cf6718', '#278453', '#8057c7'];

export type ICloudEnvironment = Record<string, string | undefined>;

export function iCloudCalendar(env: ICloudEnvironment): CalendarSource | undefined {
  const connection = iCloudConnection(env);
  return connection?.source(connection.initialNames);
}

export function iCloudConnection(env: ICloudEnvironment) {
  const username = env.HOMECALENDAR_ICLOUD_ACCOUNT?.trim();
  const password = env.HOMECALENDAR_ICLOUD_APP_PASSWORD?.trim();
  const configuredNames = env.HOMECALENDAR_ICLOUD_CALENDARS?.trim();
  if (!username && !password && !configuredNames) return undefined;

  const initialNames = [...new Set((configuredNames || 'Family').split(',').map((name) => name.trim()).filter(Boolean))];
  const describe = (names: readonly string[]) => names.map((label, index) => ({
    id: `source-${createHash('sha256').update(JSON.stringify(['icloud', username, label])).digest('hex').slice(0, 24)}`,
    label,
    color: palette[index % palette.length],
  }));

  type Discovery = { client: Awaited<ReturnType<typeof createDAVClient>>; discovered: DAVCalendar[] };
  let cached: { until: number; lookup: Promise<Discovery>; pending: boolean } | undefined;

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

  function readDiscovery(refresh = false) {
    if (!cached || (!cached.pending && (refresh || cached.until <= Date.now()))) {
      const lookup = discover();
      const entry = { until: Date.now() + 10 * 60_000, lookup, pending: true };
      cached = entry;
      void lookup.then(() => { entry.pending = false; }, () => { if (cached === entry) cached = undefined; });
    }
    return cached.lookup;
  }

  function source(names: readonly string[]): CalendarSource {
    const calendars = describe(names);
    async function readDay(day: CalendarDay, selected?: ReadonlySet<string>) {
      const requested = selected ? calendars.filter(({ id }) => selected.has(id)) : calendars;
      if (!requested.length) return { events: [], unavailable: [] };
      const lookup = readDiscovery();
      const { client, discovered } = await lookup;
      const signal = AbortSignal.timeout(12_000);
      const results = await Promise.allSettled(requested.map(async ({ id, label }) => {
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
        unavailable: requested.filter((_, index) => {
          const result = results[index];
          return result.status === 'rejected' || result.value === undefined;
        }).map(({ id }) => id),
      };
    }
    return { calendars, readDay };
  }

  async function findCalendars(refresh: boolean) {
    const { discovered } = await readDiscovery(refresh);
    const counts = new Map<string, number>();
    for (const { displayName } of discovered) {
      if (typeof displayName === 'string' && displayName.trim()) {
        counts.set(displayName, (counts.get(displayName) ?? 0) + 1);
      }
    }
    return describe([...counts].filter(([, count]) => count === 1).map(([name]) => name));
  }

  const account = createHash('sha256').update(username ?? '').digest('hex');
  return { initialNames, describe, source, findCalendars, configured: Boolean(username && password), account };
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
