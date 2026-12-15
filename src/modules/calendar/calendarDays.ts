import { Temporal } from 'temporal-polyfill';
import type { CalendarInfo, CalendarSnapshot, TodayData, TodayEvent } from '../today/events';
import { eventsByDay } from './eventsByDay';

export function calendarDays(first: Temporal.PlainDate, end: Temporal.PlainDate, timeZone: string,
  visible: CalendarInfo[], entries: ReadonlyMap<string, CalendarSnapshot> | undefined,
  agenda: CalendarSnapshot | undefined, status: TodayData['status'] | undefined) {
  const days = new Map<string, TodayEvent[]>();
  const pending = new Set<string>();
  let partial = false;
  let stale = false;
  if (status === 'wall-only' || status === 'demo') return { days, pending, partial, stale };
  for (let day = first; Temporal.PlainDate.compare(day, end) < 0; day = day.add({ days: 1 })) {
    pending.add(day.toString());
  }

  function fill(start: Temporal.PlainDate, stop: Temporal.PlainDate, snapshot: CalendarSnapshot) {
    const { data, week } = snapshot;
    if (data.status !== 'ready') return;
    const from = start.toString();
    const until = stop.toString();
    const covered = [...pending].filter((date) => date >= from && date < until);
    if (!covered.length) return;

    const events = week ? [...data.events, ...week.events] : data.events;
    const buckets = eventsByDay(first, end, timeZone, events, visible);
    for (const date of covered) {
      pending.delete(date);
      const items = buckets.get(date);
      if (items?.length) days.set(date, items);
    }
    stale ||= !!snapshot.refreshFailed || status === 'offline';
    partial ||= visible.some(({ id }) => data.unavailable?.includes(id) || week?.unavailable?.includes(id));
  }

  // Newer ranges own every date they cover, including dates cleared by a deletion.
  for (const [key, snapshot] of [...(entries ?? [])].reverse()) {
    if (!pending.size || snapshot.data.status === 'wall-only' || snapshot.data.status === 'demo') {
      return { days, pending, partial, stale };
    }
    const params = new URLSearchParams(key);
    if (params.get('timeZone') !== timeZone) continue;
    const week = params.get('weekOf');
    const start = Temporal.PlainDate.from(week ?? params.get('month') + '-01');
    fill(start, start.add(week ? { days: 7 } : { months: 1 }), snapshot);
  }
  if (pending.size && agenda?.week) {
    const tomorrow = Temporal.PlainDate.from(agenda.week.fromDate);
    fill(tomorrow.subtract({ days: 1 }), tomorrow.add({ days: 7 }), agenda);
  }
  return { days, pending, partial, stale };
}
