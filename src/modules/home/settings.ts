import type { HomeLight, HomeReading } from './types';

export interface HomeSettings {
  readingId: string;
  lightIds: string[];
  showThermostatHistory?: boolean;
}

export function isHomeSettings(value: unknown): value is HomeSettings {
  if (!value || typeof value !== 'object') return false;
  const { readingId, lightIds, showThermostatHistory } = value as Record<string, unknown>;
  return typeof readingId === 'string' && (readingId === '' || /^(sensor|climate)\.[a-z0-9_]+$/.test(readingId))
    && Array.isArray(lightIds)
    && lightIds.every((id) => typeof id === 'string' && /^light\.[a-z0-9_]+$/.test(id))
    && new Set(lightIds).size === lightIds.length
    && (showThermostatHistory === undefined || typeof showThermostatHistory === 'boolean');
}

export function defaultHomeSettings(readings: HomeReading[], lights: HomeLight[]): HomeSettings {
  return {
    readingId: (readings.find(({ kind }) => kind === 'thermostat') ?? readings[0])?.id ?? '',
    lightIds: lights.length ? [lights[0].id] : [],
  };
}
