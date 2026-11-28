export type ModuleId = 'clock' | 'weather' | 'agenda' | 'home' | 'countdown';
export const moduleSizes = ['small', 'medium', 'tall', 'wide'] as const;
export type ModuleSize = (typeof moduleSizes)[number];

export interface DashboardModule {
  id: ModuleId;
  enabled: boolean;
  size: ModuleSize;
}

export interface RegionalPreferences {
  locale: string;
  temperatureUnit: 'F' | 'C';
  timeFormat: '12h' | '24h';
  timeZone: string;
}

export interface DashboardConfiguration {
  schemaVersion: 1;
  modules: DashboardModule[];
  regionalPreferences: RegionalPreferences;
}

export interface LayoutSnapshot {
  revision: number;
  configuration: DashboardConfiguration;
  requiresPin: boolean;
}

const defaultClock: DashboardModule = { id: 'clock', enabled: true, size: 'wide' };

export const defaultConfiguration: DashboardConfiguration = {
  schemaVersion: 1,
  modules: [
    defaultClock,
    { id: 'weather', enabled: true, size: 'wide' },
    { id: 'agenda', enabled: true, size: 'wide' },
    { id: 'home', enabled: true, size: 'medium' },
    { id: 'countdown', enabled: true, size: 'medium' },
  ],
  regionalPreferences: {
    locale: 'en-US',
    temperatureUnit: 'F',
    timeFormat: '12h',
    timeZone: 'America/New_York',
  },
};

export const moduleLabels: Record<ModuleId, string> = {
  clock: 'Clock',
  weather: 'Weather',
  agenda: 'Today',
  home: 'Home controls',
  countdown: 'Countdown',
};

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function isDashboardConfiguration(value: unknown): value is DashboardConfiguration {
  if (!record(value) || value.schemaVersion !== 1 || !Array.isArray(value.modules)) return false;
  const ids = Object.keys(moduleLabels);
  if (value.modules.length !== ids.length) return false;
  const remaining = new Set(ids);
  for (const module of value.modules) {
    if (!record(module) || typeof module.id !== 'string' || !remaining.delete(module.id)
      || typeof module.enabled !== 'boolean'
      || !moduleSizes.some((size) => size === module.size)) return false;
  }
  const preferences = value.regionalPreferences;
  if (!record(preferences) || typeof preferences.locale !== 'string' || typeof preferences.timeZone !== 'string'
    || (preferences.temperatureUnit !== 'F' && preferences.temperatureUnit !== 'C')
    || (preferences.timeFormat !== '12h' && preferences.timeFormat !== '24h')) return false;
  try {
    new Intl.DateTimeFormat(preferences.locale, { timeZone: preferences.timeZone });
    return true;
  } catch {
    return false;
  }
}

export function readDashboardConfiguration(value: unknown): DashboardConfiguration | null {
  if (isDashboardConfiguration(value)) return value;
  if (!record(value) || !Array.isArray(value.modules)
    || value.modules.length !== Object.keys(moduleLabels).length - 1) return null;
  const upgraded = { ...value, modules: [defaultClock, ...value.modules] };
  return isDashboardConfiguration(upgraded) ? upgraded : null;
}

export function reorderModules(
  modules: DashboardModule[],
  moduleId: ModuleId,
  direction: 'up' | 'down',
): DashboardModule[] {
  const index = modules.findIndex((module) => module.id === moduleId);
  const target = index + (direction === 'up' ? -1 : 1);
  if (index < 0 || target < 0 || target >= modules.length) return modules;
  const reordered = [...modules];
  [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
  return reordered;
}

export interface ModuleDrop {
  target: ModuleId;
  side: 'before' | 'after';
}

export function moveModuleTo(
  modules: DashboardModule[],
  moduleId: ModuleId,
  drop: ModuleDrop,
): DashboardModule[] {
  if (moduleId === drop.target) return modules;
  const visible = modules.filter((module) => module.enabled);
  const source = visible.find((module) => module.id === moduleId);
  if (!source) return modules;

  const reordered = visible.filter((module) => module.id !== moduleId);
  const targetIndex = reordered.findIndex((module) => module.id === drop.target);
  if (targetIndex < 0) return modules;
  reordered.splice(targetIndex + Number(drop.side === 'after'), 0, source);
  if (reordered.every((module, index) => module === visible[index])) return modules;

  let visibleIndex = 0;
  return modules.map((module) => module.enabled ? reordered[visibleIndex++] : module);
}

export function nextModuleSize(size: ModuleSize): ModuleSize {
  return moduleSizes[(moduleSizes.indexOf(size) + 1) % moduleSizes.length];
}

export function sizeFromPull(size: ModuleSize, horizontal: number, vertical: number): ModuleSize {
  const distance = Math.abs(horizontal) >= Math.abs(vertical) ? horizontal : vertical;
  if (Math.abs(distance) < 22) return size;
  if (Math.abs(horizontal) >= Math.abs(vertical)) {
    if (distance > 0) return 'wide';
    if (size === 'tall') return size;
    return size === 'wide' ? 'medium' : 'small';
  }
  if (distance > 0) {
    if (size === 'small') return distance >= 65 ? 'tall' : 'medium';
    return size === 'medium' ? 'tall' : size;
  }
  return size === 'wide' || size === 'tall' ? 'medium' : 'small';
}
