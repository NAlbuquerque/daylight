import type { RegionalPreferences } from '../domain/dashboard';

export function formatTemperature(celsius: number, preferences: RegionalPreferences): string {
  const value = preferences.temperatureUnit === 'F' ? celsius * 1.8 + 32 : celsius;
  return `${Math.round(value)}°`;
}

function timeFormatter(preferences: RegionalPreferences) {
  return new Intl.DateTimeFormat(preferences.locale, {
    timeZone: preferences.timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: preferences.timeFormat === '12h',
  });
}

export function formatTime(date: Date, preferences: RegionalPreferences): string {
  return timeFormatter(preferences).format(date);
}

export function formatTimeRange(start: Date, end: Date, preferences: RegionalPreferences): string {
  return timeFormatter(preferences).formatRange(start, end);
}

export function formatClock(date: Date, preferences: RegionalPreferences) {
  const formatter = timeFormatter(preferences);
  const parts = formatter.formatToParts(date);
  return {
    time: parts.filter(({ type }) => type !== 'dayPeriod').map(({ value }) => value).join('').trim(),
    period: parts.find(({ type }) => type === 'dayPeriod')?.value,
    label: formatter.format(date),
    date: new Intl.DateTimeFormat(preferences.locale, {
      timeZone: preferences.timeZone,
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    }).format(date),
  };
}

export function formatGreeting(date: Date, timeZone: string) {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(date));
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function weatherHandoff(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  }).formatToParts(date);
  const hour = Number(parts.find(({ type }) => type === 'hour')?.value);
  const minute = Number(parts.find(({ type }) => type === 'minute')?.value);
  return Math.max(0, Math.min(1, ((hour - 17) * 60 + minute) / (5 * 60)));
}

export function formatWind(kmh: number, preferences: RegionalPreferences) {
  const imperial = preferences.temperatureUnit === 'F';
  const value = Math.round(imperial ? kmh / 1.609344 : kmh);
  return `${new Intl.NumberFormat(preferences.locale).format(value)} ${imperial ? 'mph' : 'km/h'}`;
}
