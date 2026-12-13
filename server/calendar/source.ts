import { Temporal } from 'temporal-polyfill';
import type { CalendarInfo, TodayEvent } from '../../src/modules/today/events.ts';

export function calendarDay(timeZone: string, now = new Date(), offset = 0, days = 1) {
  const date = Temporal.Instant.fromEpochMilliseconds(now.getTime()).toZonedDateTimeISO(timeZone).toPlainDate().add({ days: offset });
  const tomorrow = date.add({ days });
  const atMidnight = (day: typeof date, zone: string) => new Date(day.toZonedDateTime(zone).epochMilliseconds);
  return {
    date: date.toString(),
    endDate: tomorrow.toString(),
    includeOngoing: offset === 0,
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
  readDay(day: CalendarDay, selected?: ReadonlySet<string>): Promise<{
    events: TodayEvent[];
    unavailable: string[];
  }>;
}
