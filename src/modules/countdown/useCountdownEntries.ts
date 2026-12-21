import { useMemo } from 'react';
import { calendarPreference, countdownCalendarMode, type CalendarInfo, type UpcomingData } from '../today/events';
import type { TodaySettings } from '../today/settings';
import { countdownWindow } from './timing';

export function useCountdownEntries(upcoming: UpcomingData | undefined, calendars: readonly CalendarInfo[] | undefined,
  settings: TodaySettings, timeZone: string) {
  return useMemo(() => {
    if (upcoming?.status !== 'ready') return [];
    const preferences = new Map(calendars?.map((calendar) => [calendar.id, calendarPreference(calendar, settings)]));
    return upcoming.events.filter((event) => {
      const preference = preferences.get(event.calendar);
      return preference ? countdownCalendarMode(preference, event.dedicated) !== 'off' : event.dedicated;
    })
      .map((event) => ({ event, ...countdownWindow(event.startsAt, timeZone, event.eventType) }));
  }, [upcoming, calendars, settings, timeZone]);
}
