import { isScreenSaverSettings, type ScreenSaverSettings } from './screenSaver.ts';
import { isWallAppearance, type WallAppearance } from './wallAppearance.ts';
import { moduleCatalog, moduleIds, moduleSizes, sizesForModule, type ModuleId, type ModuleSize } from './moduleCatalog.ts';
import { defaultTodaySettings, isTodaySettings, type TodaySettings } from '../modules/today/settings.ts';
import { defaultBoardMessage, isBoardSettings, upgradeBoardFinishes, type BoardSettings } from '../modules/letter-board/message.ts';
import { isHomeSettings, type HomeSettings } from '../modules/home/settings.ts';
import { isLibrary, type Library } from '../modules/sonos/library.ts';
import type { SonosLayout } from '../modules/sonos/types.ts';

export { moduleCatalog, moduleIds, moduleSizes, sizesForModule, type ModuleId, type ModuleSize };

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

export interface SonosSettings {
  layout?: SonosLayout;
  library?: Library;
  showSleeves?: boolean;
}

export interface DashboardConfiguration {
  schemaVersion: 3;
  modules: DashboardModule[];
  regionalPreferences: RegionalPreferences;
  wallAppearance?: WallAppearance;
  screenSaver?: ScreenSaverSettings;
  moduleSettings: { agenda: TodaySettings; letterBoard: BoardSettings; sonos?: SonosSettings; home?: HomeSettings };
}

export interface LayoutSnapshot {
  revision: number;
  configuration: DashboardConfiguration;
  requiresPin: boolean;
}

export const defaultConfiguration: DashboardConfiguration = {
  schemaVersion: 3,
  modules: moduleIds.map((id) => ({ id, enabled: id !== 'sonos' && id !== 'time-weather' && id !== 'meals' && id !== 'photos' && id !== 'word', size: moduleCatalog[id].defaultSize })),
  regionalPreferences: {
    locale: 'en-US',
    temperatureUnit: 'F',
    timeFormat: '12h',
    timeZone: 'America/New_York',
  },
  moduleSettings: { agenda: defaultTodaySettings, letterBoard: { message: defaultBoardMessage } },
};

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function isDashboardConfiguration(value: unknown): value is DashboardConfiguration {
  if (!record(value) || value.schemaVersion !== 3 || !Array.isArray(value.modules)
    || !record(value.moduleSettings) || !isTodaySettings(value.moduleSettings.agenda)
    || !isBoardSettings(value.moduleSettings.letterBoard)) return false;
  if (value.moduleSettings.home !== undefined && !isHomeSettings(value.moduleSettings.home)) return false;
  const sonos = value.moduleSettings.sonos;
  if (sonos !== undefined && (!record(sonos) || (sonos.layout !== undefined && sonos.layout !== 'compact' && sonos.layout !== 'vinyl')
    || (sonos.showSleeves !== undefined && typeof sonos.showSleeves !== 'boolean')
    || (sonos.library !== undefined && !isLibrary(sonos.library)))) return false;
  if (value.modules.length !== moduleIds.length) return false;
  const remaining = new Set<string>(moduleIds);
  for (const module of value.modules) {
    if (!record(module) || typeof module.id !== 'string' || !remaining.delete(module.id)
      || typeof module.enabled !== 'boolean'
      || !sizesForModule(module.id as ModuleId).some((size) => size === module.size)) return false;
  }
  return isRegionalPreferences(value.regionalPreferences)
    && (value.wallAppearance === undefined || isWallAppearance(value.wallAppearance))
    && (value.screenSaver === undefined || isScreenSaverSettings(value.screenSaver));
}

export function isRegionalPreferences(value: unknown): value is RegionalPreferences {
  if (!record(value) || typeof value.locale !== 'string' || typeof value.timeZone !== 'string'
    || (value.temperatureUnit !== 'F' && value.temperatureUnit !== 'C')
    || (value.timeFormat !== '12h' && value.timeFormat !== '24h')) return false;
  try {
    new Intl.DateTimeFormat(value.locale, { timeZone: value.timeZone });
    return true;
  } catch {
    return false;
  }
}

export function readDashboardConfiguration(value: unknown): DashboardConfiguration | null {
  if (isDashboardConfiguration(value)) return value;
  if (!record(value) || !Array.isArray(value.modules)) return null;
  let modules = value.modules.map(module => record(module) && module.id === 'photos'
    && (module.size === 'small' || module.size === 'medium')
    ? { ...module, size: moduleCatalog.photos.defaultSize } : module);
  if (!modules.some((module: unknown) => record(module) && module.id === 'time-weather')) {
    modules = [...modules, { id: 'time-weather', enabled: false, size: moduleCatalog['time-weather'].defaultSize }];
  }
  if (!modules.some((module: unknown) => record(module) && module.id === 'sonos')) {
    modules = [...modules, { id: 'sonos', enabled: false, size: moduleCatalog.sonos.defaultSize }];
  }
  if (!modules.some((module: unknown) => record(module) && module.id === 'meals')) {
    modules = [...modules, { id: 'meals', enabled: false, size: moduleCatalog.meals.defaultSize }];
  }
  if (!modules.some((module: unknown) => record(module) && module.id === 'photos')) {
    modules = [...modules, { id: 'photos', enabled: false, size: moduleCatalog.photos.defaultSize }];
  }
  if (!modules.some((module: unknown) => record(module) && module.id === 'word')) {
    modules = [...modules, { id: 'word', enabled: false, size: moduleCatalog.word.defaultSize }];
  }
  let upgraded: unknown;
  if (value.schemaVersion === 1) {
    if (!modules.some((module: unknown) => record(module) && module.id === 'clock')) {
      modules = [{ id: 'clock', enabled: true, size: moduleCatalog.clock.defaultSize }, ...modules];
    }
    upgraded = { ...value, schemaVersion: 3, modules, moduleSettings: defaultConfiguration.moduleSettings };
  } else if (value.schemaVersion === 2 && record(value.moduleSettings)) {
    upgraded = {
      ...value,
      schemaVersion: 3,
      modules,
      moduleSettings: { ...value.moduleSettings, letterBoard: defaultConfiguration.moduleSettings.letterBoard },
    };
  } else if (value.schemaVersion === 3 && record(value.moduleSettings)) {
    const letterBoard = upgradeBoardFinishes(value.moduleSettings.letterBoard);
    upgraded = { ...value, modules, moduleSettings: { ...value.moduleSettings, letterBoard } };
  }
  return isDashboardConfiguration(upgraded) ? upgraded : null;
}

export function readLayoutSnapshot(value: unknown): LayoutSnapshot | null {
  if (!record(value) || typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision)
    || value.revision < 0 || typeof value.requiresPin !== 'boolean') return null;
  const configuration = readDashboardConfiguration(value.configuration);
  return configuration ? { revision: value.revision, configuration, requiresPin: value.requiresPin } : null;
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
