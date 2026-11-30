import { Temporal } from 'temporal-polyfill';
import { calendarPreference, visibleTodayEvents, type CalendarInfo, type TodayData, type WeekAhead } from './events';
import type { TodaySettings } from './settings';

export function agendaLookAhead(now: Date, timeZone: string, data: TodayData, week: WeekAhead | undefined,
  settings: TodaySettings, calendars: readonly CalendarInfo[]) {
  if (data.status !== 'ready' || !week) return;
  const local = Temporal.Instant.fromEpochMilliseconds(now.getTime()).toZonedDateTimeISO(timeZone);
  if (week.fromDate !== local.toPlainDate().add({ days: 1 }).toString()) return;

  const enabled = new Set(calendars.filter((calendar) => calendarPreference(calendar, settings).enabled).map(({ id }) => id));
  const events = week.events.filter((event) => enabled.has(event.calendar));
  const evening = local.hour >= 18;
  const tomorrow = events.filter((event) => event.allDay
    ? event.startsAt === week.fromDate
    : Temporal.Instant.from(event.startsAt).toZonedDateTimeISO(timeZone).toPlainDate().toString() === week.fromDate);
  return {
    evening,
    tonight: evening ? visibleTodayEvents(data.events.filter((event) => !event.allDay
      && Date.parse(event.startsAt) >= now.getTime()), settings, calendars) : [],
    tomorrow: tomorrow.slice(0, settings.eventLimit),
    count: events.length,
    partial: !!week.unavailable?.some((id) => enabled.has(id)),
  };
}
