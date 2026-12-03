import { Temporal } from 'temporal-polyfill';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatTime, formatTimeRange } from '../../lib/format';
import type { TodayEvent } from '../today/events';

const minutesPerDay = 24 * 60;
// At the minimum row height, a 45-minute slot leaves room for a 44px touch target.
const minimumSlotMinutes = 45;

type EventSlot = { event: TodayEvent; start: number; end: number; column: number };
export type EventGroup = { start: number; end: number; columns: number; slots: EventSlot[] };

export function calendarEventKey(event: TodayEvent) {
  return JSON.stringify([event.calendar, event.id, event.startsAt]);
}

export function eventTime(event: TodayEvent, preferences: RegionalPreferences) {
  if (event.allDay) return 'All day';
  const start = new Date(event.startsAt);
  const end = event.endsAt ? new Date(event.endsAt) : undefined;
  return end && end > start ? formatTimeRange(start, end, preferences) : formatTime(start, preferences);
}

export function minuteOfDay(time: { hour: number; minute: number; second: number }) {
  return time.hour * 60 + time.minute + time.second / 60;
}

export function timedGroups(events: readonly TodayEvent[], day: Temporal.PlainDate, timeZone: string) {
  const slots = events.filter(({ allDay }) => !allDay).map((event) => {
    const starts = Temporal.Instant.from(event.startsAt).toZonedDateTimeISO(timeZone);
    const ends = event.endsAt ? Temporal.Instant.from(event.endsAt).toZonedDateTimeISO(timeZone) : undefined;
    const start = starts.toPlainDate().equals(day) ? minuteOfDay(starts) : 0;
    let end = start;
    if (ends && Temporal.ZonedDateTime.compare(ends, starts) > 0) {
      end = ends.toPlainDate().equals(day) ? minuteOfDay(ends) : minutesPerDay;
    }
    const visualEnd = Math.min(minutesPerDay, Math.max(end, start + minimumSlotMinutes));
    return { event, start: Math.min(start, visualEnd - minimumSlotMinutes), end: visualEnd, column: 0 };
  }).sort((left, right) => left.start - right.start || right.end - left.end);

  const groups: EventGroup[] = [];
  let occupiedUntil: number[] = [];
  for (const slot of slots) {
    let group = groups.at(-1);
    if (!group || slot.start >= group.end) {
      group = { start: slot.start, end: slot.end, columns: 0, slots: [] };
      groups.push(group);
      occupiedUntil = [];
    }
    const openColumn = occupiedUntil.findIndex((end) => end <= slot.start);
    slot.column = openColumn < 0 ? occupiedUntil.length : openColumn;
    occupiedUntil[slot.column] = slot.end;
    group.end = Math.max(group.end, slot.end);
    group.columns = occupiedUntil.length;
    group.slots.push(slot);
  }
  return groups;
}

export function allDaySpans(dates: readonly Temporal.PlainDate[], days: ReadonlyMap<string, readonly TodayEvent[]>) {
  const spans = new Map<string, { event: TodayEvent; start: number; end: number }>();
  dates.forEach((date, index) => {
    for (const event of days.get(date.toString()) ?? []) {
      if (!event.allDay) continue;
      const key = calendarEventKey(event);
      const span = spans.get(key);
      if (span) span.end = index + 1;
      else spans.set(key, { event, start: index, end: index + 1 });
    }
  });
  const occupiedUntil: number[] = [];
  return [...spans.values()].sort((left, right) => left.start - right.start || right.end - left.end).map((span) => {
    const row = occupiedUntil.findIndex((end) => end <= span.start);
    const index = row < 0 ? occupiedUntil.length : row;
    occupiedUntil[index] = span.end;
    return { ...span, row: index + 1 };
  });
}

export function timelineHours(groups: readonly EventGroup[]) {
  return groups.reduce(({ start, end }, group) => ({
    start: Math.min(start, Math.floor(group.start / 60)),
    end: Math.max(end, Math.ceil(group.end / 60)),
  }), { start: 8, end: 18 });
}
