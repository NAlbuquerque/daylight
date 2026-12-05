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

function temperatureFormat(value: number, { locale, temperatureUnit }: RegionalPreferences, maximumFractionDigits: number) {
  const fahrenheit = temperatureUnit === 'F';
  return {
    value: fahrenheit ? value * 1.8 + 32 : value,
    formatter: new Intl.NumberFormat(locale, {
      style: 'unit', unit: fahrenheit ? 'fahrenheit' : 'celsius', maximumFractionDigits,
    }),
  };
}

export function formatReading(value: number, kind: HomeReading['kind'], preferences: RegionalPreferences, maximumFractionDigits = 0) {
  if (kind === 'humidity') return new Intl.NumberFormat(preferences.locale, { style: 'percent' }).format(value / 100);
  const temperature = temperatureFormat(value, preferences, maximumFractionDigits);
  return temperature.formatter.format(temperature.value);
}

export function thermostatDialParts(value: number, preferences: RegionalPreferences) {
  const temperature = temperatureFormat(value, preferences, 0);
  return temperature.formatter.formatToParts(temperature.value);
}

export function thermostatStatus(reading: HomeReading, preferences: RegionalPreferences) {
  const mode = reading.mode?.replaceAll('_', ' ').replace(/^./, (character) => character.toUpperCase());
  const target = reading.target == null ? undefined : `Set to ${formatReading(reading.target, reading.kind, preferences)}`;
  return [mode, target].filter(Boolean).join(' · ');
}
