import { Temporal } from 'temporal-polyfill';
import type { CalendarInfo, TodayEvent } from '../today/events';

export function eventsByDay(first: Temporal.PlainDate, next: Temporal.PlainDate, timeZone: string,
  events: readonly TodayEvent[], calendars: readonly CalendarInfo[]) {
  const enabled = new Set(calendars.map(({ id }) => id));
  const buckets = new Map<string, TodayEvent[]>();
  for (const event of events) {
    if (!enabled.has(event.calendar)) continue;
    const start = event.allDay ? Temporal.PlainDate.from(event.startsAt)
      : Temporal.Instant.from(event.startsAt).toZonedDateTimeISO(timeZone).toPlainDate();
    let end = start.add({ days: 1 });
    if (event.endsAt) {
      if (event.allDay) {
        const endDate = Temporal.PlainDate.from(event.endsAt);
        if (Temporal.PlainDate.compare(endDate, end) > 0) end = endDate;
      } else {
        const from = Temporal.Instant.from(event.startsAt);
        const until = Temporal.Instant.from(event.endsAt);
        if (Temporal.Instant.compare(until, from) > 0) {
          end = until.subtract({ milliseconds: 1 }).toZonedDateTimeISO(timeZone).toPlainDate().add({ days: 1 });
        }
      }
    }
    for (let day = Temporal.PlainDate.compare(start, first) < 0 ? first : start;
      Temporal.PlainDate.compare(day, end) < 0 && Temporal.PlainDate.compare(day, next) < 0; day = day.add({ days: 1 })) {
      const key = day.toString();
      const items = buckets.get(key) ?? [];
      items.push(event);
      buckets.set(key, items);
    }
  }
  return buckets;
}
