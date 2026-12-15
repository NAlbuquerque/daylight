import { useEffect, useReducer, useState } from 'react';
import { Temporal } from 'temporal-polyfill';
import type { CalendarSnapshot, TodayEvent } from './events';

export function useCalendarDate(timeZone: string, enabled: boolean) {
  // Read synchronously on reactivation in case the hidden page crossed midnight.
  const date = Temporal.Now.plainDateISO(timeZone).toString();
  const [, tick] = useReducer((value: number) => value + 1, 0);
  useEffect(() => {
    if (!enabled) return;
    const now = Temporal.Now.zonedDateTimeISO(timeZone);
    const midnight = now.add({ days: 1 }).startOfDay();
    const timer = setTimeout(tick, midnight.epochMilliseconds - now.epochMilliseconds);
    return () => clearTimeout(timer);
  }, [date, enabled, timeZone]);
  return date;
}

export function useCalendar(timeZone: string, active: boolean, includeUpcoming: boolean, includeWeek: boolean): CalendarSnapshot | undefined {
  const query = new URLSearchParams({ timeZone });
  if (includeWeek) query.set('week', '1');
  else query.set('today', '0');
  if (includeUpcoming) query.set('upcoming', '1');
  const date = useCalendarDate(timeZone, active);
  return useCalendarSnapshot(query.toString(), active, { snapshotKey: query + '/' + date });
}

const recentRangeLimit = 6;

function keepUnavailableEvents(value: CalendarSnapshot, previous?: CalendarSnapshot): CalendarSnapshot {
  if (value.data.status !== 'ready' || previous?.data.status !== 'ready') return value;
  const configured = new Set(value.calendars.map(({ id }) => id));
  function merge(events: readonly TodayEvent[], old: readonly TodayEvent[], unavailable?: readonly string[]) {
    if (!unavailable?.length) return events;
    const refreshed = new Set(events.map(({ id }) => id));
    const retained = old.filter(({ id, calendar }) =>
      unavailable.includes(calendar) && configured.has(calendar) && !refreshed.has(id));
    return [...events, ...retained].sort((left, right) =>
      Number(!!right.allDay) - Number(!!left.allDay) || left.startsAt.localeCompare(right.startsAt));
  }
  const upcoming = value.upcoming?.status === 'offline' && previous.upcoming?.status === 'ready'
    ? { ...previous.upcoming, stale: true } : value.upcoming;
  return {
    ...value,
    data: { ...value.data, events: merge(value.data.events, previous.data.events, value.data.unavailable) },
    week: value.week && previous.week?.fromDate === value.week.fromDate
      ? { ...value.week, events: merge(value.week.events, previous.week.events, value.week.unavailable) } : value.week,
    upcoming,
  };
}

type Options = { refreshMs?: number; snapshotKey?: string };

export function useCalendarCache(query: string, active: boolean, { snapshotKey = query, refreshMs = 30_000 }: Options = {}) {
  const [snapshots, setSnapshots] = useState<{ entries: Map<string, CalendarSnapshot>; calendars: CalendarSnapshot['calendars'] }>();
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    function publish(value?: CalendarSnapshot) {
      if (controller.signal.aborted) return;
      setSnapshots((current) => {
        const previous = current?.entries.get(snapshotKey);
        const offline = !value || value.data.status === 'offline' || value.data.status === 'loading';
        const next: CalendarSnapshot = offline && previous?.data.status === 'ready'
          ? { ...previous, refreshFailed: true }
          : value ? keepUnavailableEvents(value, previous)
            : { calendars: current?.calendars ?? [], data: { status: 'offline' } };
        const entries = new Map(next.data.status !== 'wall-only' && next.data.status !== 'demo' ? current?.entries : undefined);
        // A failed refresh must not outrank a more recent overlapping result.
        if (!offline) entries.delete(snapshotKey);
        entries.set(snapshotKey, next);
        if (entries.size > recentRangeLimit) entries.delete(entries.keys().next().value!);
        return { entries, calendars: next.calendars };
      });
    }
    async function refresh() {
      try {
        const response = await fetch(`/api/calendars?${query}`, {
          headers: { 'X-Daylight-Calendar': '1' },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        if (response.status === 401 || response.status === 403) {
          publish({ calendars: [], data: { status: 'wall-only' } });
          return;
        }
        if (!response.ok) throw new Error('Calendar is unavailable.');
        publish(await response.json() as CalendarSnapshot);
      } catch {
        publish();
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, refreshMs);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [query, active, snapshotKey, refreshMs]);

  return snapshots;
}

export function useCalendarSnapshot(query: string, active: boolean, options: Options = {}): CalendarSnapshot | undefined {
  const snapshots = useCalendarCache(query, active, options);
  const { snapshotKey = query } = options;
  const current = snapshots?.entries.get(snapshotKey);
  return current ?? (snapshots && { calendars: snapshots.calendars, data: { status: 'loading' } });
}
