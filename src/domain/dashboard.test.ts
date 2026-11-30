import { describe, expect, it } from 'vitest';
import { defaultConfiguration, moveModuleTo, nextModuleSize, readDashboardConfiguration, sizeFromPull } from './dashboard';

describe('dashboard layout', () => {
  it('moves a module to the target module position', () => {
    const reordered = moveModuleTo(defaultConfiguration.modules, 'countdown', { target: 'agenda', side: 'before' });
    expect(reordered.map((module) => module.id)).toEqual(['clock', 'weather', 'countdown', 'agenda', 'home', 'sonos']);
  });

  it('inserts after a target and keeps hidden slots in place', () => {
    const modules = defaultConfiguration.modules.map((module) =>
      module.id === 'agenda' ? { ...module, enabled: false } : module,
    );
    const reordered = moveModuleTo(modules, 'weather', { target: 'home', side: 'after' });
    expect(reordered.map((module) => module.id)).toEqual(['clock', 'home', 'agenda', 'weather', 'countdown', 'sonos']);
    expect(reordered[2]).toBe(modules[2]);
    expect(moveModuleTo(reordered, 'weather', { target: 'home', side: 'after' })).toBe(reordered);
  });

  it('adds Clock ahead of legacy modules while preserving their order and settings', () => {
    const modules = defaultConfiguration.modules.filter((module) => module.id !== 'clock' && module.id !== 'sonos').reverse();
    const legacy = { ...defaultConfiguration, schemaVersion: 1, modules };
    expect(readDashboardConfiguration(legacy)?.modules).toEqual([
      { id: 'clock', enabled: true, size: 'wide' },
      ...modules,
      { id: 'sonos', enabled: false, size: 'medium' },
    ]);
    expect(readDashboardConfiguration({ ...legacy, modules: modules.slice(1) })).toBeNull();
    const hiddenClock = {
      ...defaultConfiguration,
      modules: [...modules, { id: 'clock', enabled: false, size: 'small' }, { id: 'sonos', enabled: false, size: 'medium' }],
    };
    expect(readDashboardConfiguration(hiddenClock)).toBe(hiddenClock);
  });

  it('adds Today defaults to v1 layouts that already have a customized Clock', () => {
    const modules = defaultConfiguration.modules.map((module) =>
      module.id === 'clock' ? { ...module, enabled: false, size: 'small' } : module,
    );
    const { regionalPreferences } = defaultConfiguration;
    const migrated = readDashboardConfiguration({ schemaVersion: 1, modules, regionalPreferences });
    expect(migrated).toEqual({ ...defaultConfiguration, modules });
    expect(readDashboardConfiguration({ ...migrated, schemaVersion: 4 })).toBeNull();
    expect(readDashboardConfiguration({
      ...migrated,
      moduleSettings: { agenda: { calendars: ['school'], eventLimit: 0, showLocations: true } },
    })).toBeNull();
  });

  it('adds the board to a v2 layout while preserving Today settings', () => {
    const agenda = { calendars: ['family'], eventLimit: 2, showLocations: false };
    const migrated = readDashboardConfiguration({
      ...defaultConfiguration,
      schemaVersion: 2,
      moduleSettings: { agenda },
    });
    expect(migrated?.moduleSettings.agenda).toEqual(agenda);
    expect(migrated?.moduleSettings.letterBoard).toEqual(defaultConfiguration.moduleSettings.letterBoard);
  });

  it('adds Sonos hidden to saved layouts while preserving the existing order', () => {
    const modules = defaultConfiguration.modules.filter(({ id }) => id !== 'sonos').reverse();
    expect(readDashboardConfiguration({ ...defaultConfiguration, modules })?.modules).toEqual([
      ...modules, { id: 'sonos', enabled: false, size: 'medium' },
    ]);
  });

  it('cycles through the supported module sizes', () => {
    expect(nextModuleSize('medium')).toBe('tall');
    expect(nextModuleSize('wide')).toBe('small');
  });

  it('ignores jitter and snaps pulls to the matching direction', () => {
    expect(sizeFromPull('medium', 10, 9)).toBe('medium');
    expect(sizeFromPull('medium', 40, 10)).toBe('wide');
    expect(sizeFromPull('wide', -35, 5)).toBe('medium');
    expect(sizeFromPull('small', 5, 35)).toBe('medium');
    expect(sizeFromPull('small', 5, 70)).toBe('tall');
    expect(sizeFromPull('medium', 5, 35)).toBe('tall');
    expect(sizeFromPull('tall', 5, -35)).toBe('medium');
    expect(sizeFromPull('medium', 5, -35)).toBe('small');
  });
});
