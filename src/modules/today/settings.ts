export const todayCalendars = {
  school: 'School',
  sports: 'Sports',
  family: 'Family',
} as const;

export type TodayCalendar = keyof typeof todayCalendars;
export const todayCalendarIds = Object.keys(todayCalendars) as TodayCalendar[];
export const todayEventLimits = [1, 2, 3, 4, 5] as const;
type TodayEventLimit = (typeof todayEventLimits)[number];

export interface CalendarPreference {
  enabled: boolean;
  color: string;
  persistentAlerts?: PersistentAlertMode;
  countdown?: CountdownCalendarMode;
  meals?: boolean;
  school?: boolean;
}

export const persistentAlertModes = ['off', 'marked', 'all'] as const;
export type PersistentAlertMode = (typeof persistentAlertModes)[number];

export const countdownCalendarModes = ['off', 'marked', 'all'] as const;
export type CountdownCalendarMode = (typeof countdownCalendarModes)[number];

export interface CalendarOption {
  id: string;
  label: string;
  connected: boolean;
  showInCalendar: boolean;
  meals?: boolean;
  school?: boolean;
  persistentAlerts?: PersistentAlertMode;
  countdown: CountdownCalendarMode;
}

export const familyLimit = 12;
export interface FamilyProfile {
  name: string;
  email: string;
  photo?: string;
}

export interface FamilySnapshot {
  revision: number;
  profiles: FamilyProfile[];
}

export interface CalendarSettingsSnapshot {
  revision: number;
  configured: boolean;
  available: boolean;
  calendars: CalendarOption[];
}

export function isCalendarColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

export interface TodaySettings {
  calendars: TodayCalendar[];
  eventLimit: TodayEventLimit;
  showLocations: boolean;
  showTravelEstimates?: boolean;
  headerTheme?: 'americana' | 'none';
  calendarPreferences?: Record<string, CalendarPreference>;
}

export const defaultTodaySettings: TodaySettings = {
  calendars: todayCalendarIds,
  eventLimit: 3,
  showLocations: true,
  showTravelEstimates: true,
};

export function isTodaySettings(value: unknown): value is TodaySettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { calendars, eventLimit, showLocations, showTravelEstimates, headerTheme, calendarPreferences } = value as Record<string, unknown>;
  return Array.isArray(calendars)
    && calendars.every((calendar) => todayCalendarIds.some((id) => id === calendar))
    && new Set(calendars).size === calendars.length
    && todayEventLimits.some((limit) => limit === eventLimit)
    && typeof showLocations === 'boolean'
    && (showTravelEstimates === undefined || typeof showTravelEstimates === 'boolean')
    && (headerTheme === undefined || headerTheme === 'americana' || headerTheme === 'none')
    && (calendarPreferences === undefined || isCalendarPreferences(calendarPreferences));
}

function isCalendarPreferences(value: unknown): value is Record<string, CalendarPreference> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.entries(value).every(([id, entry]) =>
      (todayCalendarIds.some((calendar) => calendar === id) || /^source-[0-9a-f]{24}$/.test(id))
      && entry && typeof entry === 'object' && typeof entry.enabled === 'boolean' && isCalendarColor(entry.color)
      && (entry.school === undefined || typeof entry.school === 'boolean')
      && (entry.meals === undefined || typeof entry.meals === 'boolean')
      && (entry.persistentAlerts === undefined || persistentAlertModes.includes(entry.persistentAlerts))
      && (entry.countdown === undefined || countdownCalendarModes.includes(entry.countdown)));
}
