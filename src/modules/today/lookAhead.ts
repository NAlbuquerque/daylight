import { schoolDays } from './school';
import { Temporal } from 'temporal-polyfill';
import { calendarPreference, visibleTodayEvents, type CalendarInfo, type TodayData, type WeekAhead } from './events';
import type { TodaySettings } from './settings';

export function agendaLookAhead(now: Date, timeZone: string, data: TodayData, week: WeekAhead | undefined,
  settings: TodaySettings, calendars: readonly CalendarInfo[], fillUpcoming = false) {
  if (data.status !== 'ready' || !week) return;
  const local = Temporal.Instant.fromEpochMilliseconds(now.getTime()).toZonedDateTimeISO(timeZone);
  if (week.fromDate !== local.toPlainDate().add({ days: 1 }).toString()) return;

  const enabled = new Set(calendars.filter((calendar) => calendarPreference(calendar, settings).enabled).map(({ id }) => id));
  const events = week.events.filter((event) => enabled.has(event.calendar));
  const evening = local.hour >= 18;
  const datedEvents = events.map((event) => ({
    event,
    day: event.allDay ? event.startsAt
      : Temporal.Instant.from(event.startsAt).toZonedDateTimeISO(timeZone).toPlainDate().toString(),
  }));
  const tomorrow = datedEvents.filter(({ day }) => day === week.fromDate).map(({ event }) => event);
  const todayCount = data.events.filter((event) => enabled.has(event.calendar)).length;
  const displayedDayCount = evening ? tomorrow.length : todayCount;
  const expand = displayedDayCount >= 1 && displayedDayCount <= 2;
  const later = datedEvents.filter(({ day }) => day > week.fromDate);
  const tomorrowPreview = fillUpcoming ? tomorrow : evening || expand ? tomorrow.slice(0, settings.eventLimit) : [];
  const previewLimit = evening ? settings.eventLimit : settings.eventLimit - tomorrowPreview.length;
  if (fillUpcoming || expand) later.sort((a, b) => a.day.localeCompare(b.day));
  return {
    school: week.school && settings.calendarPreferences?.[week.school.id]?.school ? {
      stale: week.unavailable?.includes(week.school.id),
      days: schoolDays(week.school.events, local.toPlainDate().toString(), week.fromDate, evening),
    } : undefined,
    evening,
    tomorrowDate: week.fromDate,
    tonight: evening ? visibleTodayEvents(data.events.filter((event) => !event.allDay
      && Date.parse(event.startsAt) >= now.getTime()), settings, calendars) : [],
    tomorrow: tomorrowPreview,
    preview: fillUpcoming ? later : expand ? later.slice(0, previewLimit) : [],
    count: later.length,
    partial: !!week.unavailable?.some((id) => enabled.has(id)),
  };
}
