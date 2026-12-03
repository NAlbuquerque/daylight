import type { RegionalPreferences } from '../../domain/dashboard';
import type { HomeReading, HomeSnapshot } from './types';

const messages = {
  offline: 'Home Assistant is unavailable.',
  unconfigured: 'Connect Home Assistant to see your devices.',
  'wall-only': 'Available on the wall display.',
};

export function homeStatus(snapshot?: HomeSnapshot) {
  return !snapshot ? 'Connecting to Home Assistant…' : snapshot.status === 'ready'
    ? 'No supported devices selected.' : messages[snapshot.status];
}

export function formatReading(value: number, kind: HomeReading['kind'], { locale, temperatureUnit }: RegionalPreferences) {
  if (kind === 'humidity') return new Intl.NumberFormat(locale, { style: 'percent' }).format(value / 100);
  const fahrenheit = temperatureUnit === 'F';
  return new Intl.NumberFormat(locale, {
    style: 'unit', unit: fahrenheit ? 'fahrenheit' : 'celsius', maximumFractionDigits: 0,
  }).format(fahrenheit ? value * 1.8 + 32 : value);
}

export function thermostatStatus(reading: HomeReading, preferences: RegionalPreferences) {
  const mode = reading.mode?.replaceAll('_', ' ').replace(/^./, (character) => character.toUpperCase());
  const target = reading.target == null ? undefined : `Set to ${formatReading(reading.target, reading.kind, preferences)}`;
  return [mode, target].filter(Boolean).join(' · ');
}
