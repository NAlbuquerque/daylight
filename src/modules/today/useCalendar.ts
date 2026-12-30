import { useEffect, useReducer, useState } from 'react';
import { Temporal } from 'temporal-polyfill';
import { initialRetryMs, useInitialRetry } from '../../lib/useInitialRetry';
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

const loading: CalendarSnapshot = { calendars: [], data: { status: 'loading' } };

export function useCalendar(timeZone: string, active: boolean, includeUpcoming: boolean, includeWeek: boolean) {
  const date = useCalendarDate(timeZone, active);
  // Settings only needs the list of calendars. Either dashboard read supplies it.
  const query = new URLSearchParams({ timeZone });
  if (includeWeek) query.set('week', '1');
  else query.set('today', '0');
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [revision, refresh] = useReducer((n) => n + 1, 0);
  async function dismissReminder(id: string) {
    const response = await fetch('/api/calendar-reminders?id=' + encodeURIComponent(id), {
      method: 'POST', headers: { 'X-Daylight-Calendar': '1' }, signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Reminder dismissal failed');
    setDismissed(previous => [...previous, id]);
    refresh();
  }
  const agenda = useCalendarSnapshot(query.toString(), active && (includeWeek || !includeUpcoming), {
    snapshotKey: query + '/' + date, retryInitial: true, refreshKey: revision,
  }) ?? loading;
  const upcoming = new URLSearchParams({ timeZone, today: '0', upcoming: '1' });
  const countdown = useCalendarSnapshot(upcoming.toString(), active && includeUpcoming, {
    snapshotKey: upcoming + '/' + date, retryInitial: true,
  }) ?? loading;

  // An access or configuration change applies to both cards.
  const source = includeWeek || !includeUpcoming ? agenda : countdown;
  // Hide saved dismissals immediately, including during a refresh or a wall app switch.
  const pending = source.reminders;
  const calendar = pending && dismissed.length
    ? { ...source, reminders: pending.filter(item => !dismissed.includes(item.id)) } : source;
  if (source.data.status === 'ready' && dismissed.some(id => !pending?.some(item => item.id === id))) {
    setDismissed(dismissed.filter(id => pending?.some(item => item.id === id)));
  }
  if (calendar.data.status === 'wall-only' || calendar.data.status === 'demo') return { calendar, countdown: calendar, dismissReminder };
  if (includeUpcoming && (countdown.data.status === 'wall-only' || countdown.data.status === 'demo')) {
    return { calendar: countdown, countdown, dismissReminder };
  }
  return { calendar, countdown, dismissReminder };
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
      ? { ...value.week,
        school: value.week.school && value.week.school.id === previous.week.school?.id
          && value.week.unavailable?.includes(value.week.school.id) ? previous.week.school : value.week.school,
        events: merge(value.week.events, previous.week.events, value.week.unavailable) } : value.week,
    upcoming,
  };
}

type Options = { refreshKey?: number; refreshMs?: number; snapshotKey?: string; retryInitial?: boolean };

function unavailable(value?: CalendarSnapshot) {
  if (!value || value.data.status === 'offline' || value.upcoming?.status === 'offline') return true;
  return value.data.status === 'ready' && !!value.data.unavailable?.length
    && !value.data.events.length && !value.week?.events.length;
}

export function useCalendarCache(query: string, active: boolean, { refreshKey, snapshotKey = query, refreshMs = 30_000, retryInitial = false }: Options = {}) {
  const shouldRetry = useInitialRetry();
  const [snapshots, setSnapshots] = useState<{ entries: Map<string, CalendarSnapshot>; calendars: CalendarSnapshot['calendars'] }>();
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    function publish(value?: CalendarSnapshot) {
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
      let value: CalendarSnapshot | undefined;
      try {
        const response = await fetch(`/api/calendars?${query}`, {
          headers: { 'X-Daylight-Calendar': '1' },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
        });
        if (response.status === 401 || response.status === 403) {
          value = { calendars: [], data: { status: 'wall-only' } };
        } else if (response.ok) {
          value = await response.json() as CalendarSnapshot;
          // A photo travels once per snapshot, even for a month of recurring events.
          if (value.family && value.data.status === 'ready') {
            const events = new Map([...value.data.events, ...value.week?.events ?? []].map(event => [event.id, event]));
            for (const { ids, ...member } of value.family) {
              for (const id of ids) {
                const event = events.get(id);
                if (event) (event.family ??= []).push(member);
              }
            }
          }
        }
      } catch { /* Retry failed reads while the page is active. */ }
      if (controller.signal.aborted) return;
      const retry = retryInitial && shouldRetry(unavailable(value));
      if (!retry) publish(value);
      timer = setTimeout(refresh, retry ? initialRetryMs : refreshMs);
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [query, active, snapshotKey, refreshKey, refreshMs, retryInitial, shouldRetry]);

  return snapshots;
}

export function useCalendarSnapshot(query: string, active: boolean, options: Options = {}): CalendarSnapshot | undefined {
  const snapshots = useCalendarCache(query, active, options);
  const { snapshotKey = query } = options;
  const current = snapshots?.entries.get(snapshotKey);
  return current ?? (snapshots && { calendars: snapshots.calendars, data: { status: 'loading' } });
}
