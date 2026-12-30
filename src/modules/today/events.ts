import type { CountdownEventType } from '../countdown/eventTypes.ts';
import { todayCalendarIds, todayCalendars, type CalendarPreference, type CountdownCalendarMode, type TodaySettings } from './settings.ts';

export interface CalendarInfo {
  id: string;
  label: string;
  color: string;
  dedicatedCountdown?: boolean;
}

export interface FamilyMember {
  name: string;
  photo?: string;
}

export interface TodayEvent {
  family?: FamilyMember[];
  id: string;
  calendar: string;
  startsAt: string;
  endsAt?: string;
  alertAt?: string;
  persistent?: boolean;
  title: string;
  allDay?: boolean;
  location?: string;
  detail?: string;
}

export type TodayData =
  | { status: 'ready'; events: readonly TodayEvent[]; unavailable?: readonly string[] }
  | { status: 'offline' | 'loading' | 'wall-only' | 'demo' };

export const upcomingDays = 30;
export const upcomingEventLimit = 3;

export type UpcomingEvent = Pick<TodayEvent, 'id' | 'calendar' | 'title' | 'startsAt'> & {
  dedicated?: boolean;
  eventType?: CountdownEventType;
};

export type UpcomingData =
  | { status: 'ready'; events: UpcomingEvent[]; stale?: boolean }
  | { status: 'offline' };

export interface WeekAhead {
  school?: { id: string; events: Pick<TodayEvent, 'startsAt' | 'title'>[] };
  fromDate: string;
  events: readonly TodayEvent[];
  unavailable?: readonly string[];
}

export interface CalendarReminder {
  id: string;
  calendar: string;
  title: string;
  startsAt: string;
  alertAt: string;
}

export interface CalendarSnapshot {
  reminders?: CalendarReminder[];
  family?: (FamilyMember & { ids: string[] })[];
  refreshFailed?: boolean;
  calendars: CalendarInfo[];
  travelCalendars?: string[];
  upcoming?: UpcomingData;
  week?: WeekAhead;
  data: TodayData;
}

const sampleColors = { school: '#226dc9', sports: '#cf6718', family: '#c73976' };
export const sampleCalendars: readonly CalendarInfo[] = todayCalendarIds.map((id) => ({
  id, label: todayCalendars[id], color: sampleColors[id],
}));

export function calendarPreference(calendar: CalendarInfo, settings: TodaySettings): CalendarPreference {
  const stored = settings.calendarPreferences;
  if (stored && Object.hasOwn(stored, calendar.id)) return stored[calendar.id];
  return {
    enabled: calendar.id.startsWith('source-') || settings.calendars.some((id) => id === calendar.id),
    color: calendar.color,
  };
}

export function countdownCalendarMode(preference: CalendarPreference, dedicated = false): CountdownCalendarMode {
  return preference.countdown ?? (dedicated ? 'all' : preference.enabled ? 'marked' : 'off');
}

export function visibleTodayEvents(events: readonly TodayEvent[], settings: TodaySettings, calendars = sampleCalendars) {
  const enabled = new Set(calendars.filter((calendar) => calendarPreference(calendar, settings).enabled).map(({ id }) => id));
  return events.filter((event) => enabled.has(event.calendar)).slice(0, settings.eventLimit);
}
