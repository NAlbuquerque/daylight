import { useEffect, useState } from 'react';
import type { CalendarSnapshot } from './events';

export function useCalendar(timeZone: string, active: boolean, includeUpcoming: boolean, includeWeek: boolean): CalendarSnapshot | undefined {
  const query = new URLSearchParams({ timeZone });
  if (includeWeek) query.set('week', '1');
  else query.set('today', '0');
  if (includeUpcoming) query.set('upcoming', '1');
  return useCalendarSnapshot(query.toString(), active, { snapshotKey: timeZone });
}

type CachedSnapshot = CalendarSnapshot & { refreshFailed?: boolean };
const recentRangeLimit = 6;

function keepUnavailableEvents(value: CalendarSnapshot, previous?: CalendarSnapshot): CalendarSnapshot {
  if (value.data.status !== 'ready' || !value.data.unavailable?.length || previous?.data.status !== 'ready') return value;
  const unavailable = new Set(value.data.unavailable);
  const configured = new Set(value.calendars.map(({ id }) => id));
  const refreshed = new Set(value.data.events.map(({ id }) => id));
  const retained = previous.data.events.filter(({ id, calendar }) =>
    unavailable.has(calendar) && configured.has(calendar) && !refreshed.has(id));
  if (!retained.length) return value;
  const events = [...value.data.events, ...retained].sort((left, right) =>
    Number(!!right.allDay) - Number(!!left.allDay) || left.startsAt.localeCompare(right.startsAt));
  return { ...value, data: { ...value.data, events } };
}

export function useCalendarSnapshot(query: string, active: boolean, { snapshotKey = query, keepRanges = false, fallbackKey, refreshMs = 30_000 }: { refreshMs?: number; snapshotKey?: string; keepRanges?: boolean; fallbackKey?: string } = {}): CachedSnapshot | undefined {
  const [snapshots, setSnapshots] = useState<{ entries: Map<string, CachedSnapshot>; calendars: CalendarSnapshot['calendars'] }>();
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    function publish(value?: CalendarSnapshot) {
      if (controller.signal.aborted) return;
      setSnapshots((current) => {
        const previous = current?.entries.get(snapshotKey);
        const offline = !value || value.data.status === 'offline';
        const next: CachedSnapshot = keepRanges && offline && previous?.data.status === 'ready'
          ? { ...previous, refreshFailed: true }
          : value ? (keepRanges ? keepUnavailableEvents(value, previous) : value)
            : { calendars: current?.calendars ?? [], data: { status: 'offline' } };
        const entries = new Map(keepRanges && next.data.status !== 'wall-only' && next.data.status !== 'demo' ? current?.entries : undefined);
        entries.delete(snapshotKey);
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
  }, [query, active, snapshotKey, keepRanges, refreshMs]);

  const current = snapshots?.entries.get(snapshotKey);
  const fallback = fallbackKey ? snapshots?.entries.get(fallbackKey) : undefined;
  if (current?.data.status !== 'ready' && fallback?.data.status === 'ready') {
    return current?.data.status === 'offline' ? { ...fallback, refreshFailed: true } : fallback;
  }
  return current ?? (snapshots && { calendars: snapshots.calendars, data: { status: 'loading' } });
}
