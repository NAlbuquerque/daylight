import { Temporal } from 'temporal-polyfill';
import { calendarPreference, type CalendarSnapshot } from '../modules/today/events';
import type { TodaySettings } from '../modules/today/settings';

export type ClockAgenda = { calendar: CalendarSnapshot; settings: TodaySettings };

export function clockEvents({ calendar, settings }: ClockAgenda, now: Date, timeZone: string) {
  if (calendar.data.status !== 'ready') return [];
  const colors = new Map<string, string>();
  for (const source of calendar.calendars) {
    const preference = calendarPreference(source, settings);
    if (preference.enabled) colors.set(source.id, preference.color);
  }
  const today = Temporal.Instant.fromEpochMilliseconds(now.getTime()).toZonedDateTimeISO(timeZone).toPlainDate();
  const tomorrow = today.add({ days: 1 });
  return [...calendar.data.events, ...calendar.week?.events ?? []].flatMap((event) => {
    const color = colors.get(event.calendar);
    if (!color) return [];
    const start = event.allDay
      ? Temporal.PlainDate.from(event.startsAt).toZonedDateTime(timeZone)
      : Temporal.Instant.from(event.startsAt).toZonedDateTimeISO(timeZone);
    const day = start.toPlainDate();
    if (event.allDay ? Temporal.PlainDate.compare(day, today) < 0 : start.epochMilliseconds < now.getTime()) return [];
    return [{ event, color, date: new Date(start.epochMilliseconds), today: day.equals(today), tomorrow: day.equals(tomorrow) }];
  }).sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 3);
}
