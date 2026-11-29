import { Temporal } from 'temporal-polyfill';
import type { CalendarInfo, TodayEvent } from '../../src/modules/today/events.ts';

export function calendarDay(timeZone: string, now = new Date()) {
  const date = Temporal.Instant.fromEpochMilliseconds(now.getTime()).toZonedDateTimeISO(timeZone).toPlainDate();
  const tomorrow = date.add({ days: 1 });
  const atMidnight = (day: typeof date, zone: string) => new Date(day.toZonedDateTime(zone).epochMilliseconds);
  return {
    date: date.toString(),
    timeZone,
    start: atMidnight(date, timeZone),
    end: atMidnight(tomorrow, timeZone),
    // CalDAV evaluates date-only events in the collection's time zone. Query a
    // slightly wider window and filter the returned occurrences to Daylight's day.
    queryStart: atMidnight(date.subtract({ days: 1 }), 'UTC'),
    queryEnd: atMidnight(tomorrow.add({ days: 1 }), 'UTC'),
  };
}

export type CalendarDay = ReturnType<typeof calendarDay>;

export interface CalendarSource {
  calendars: readonly CalendarInfo[];
  readDay(day: CalendarDay): Promise<{
    events: TodayEvent[];
    unavailable: string[];
  }>;
}
