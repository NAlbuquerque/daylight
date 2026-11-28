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
