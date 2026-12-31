import { describe, expect, it } from 'vitest';
import { defaultConfiguration, moveModuleTo, readDashboardConfiguration } from './dashboard';

describe('dashboard layout', () => {
  it('preserves Letter Board appearance and validates its optional controls', () => {
    const letterBoard = { message: 'Hello', style: 'chalkboard', fontSize: 120, borderWidth: 0, borderFinish: 'dark' };
    const withBoard = (board: Record<string, unknown>) => ({
      ...defaultConfiguration, moduleSettings: { ...defaultConfiguration.moduleSettings, letterBoard: board },
    });
    expect(readDashboardConfiguration(withBoard({ message: 'Old board' }))?.moduleSettings.letterBoard).toEqual({ message: 'Old board' });
    expect(readDashboardConfiguration(withBoard(letterBoard))?.moduleSettings.letterBoard).toEqual(letterBoard);
    for (const lights of ['christmas-lights', 'warm-white-lights', 'multicolor-leds', 'warm-white-leds']) {
      const borderFinish = lights.startsWith('warm-white') ? 'walnut' : 'evergreen';
      const festiveBoard = { ...letterBoard, borderFinish, theme: 'christmas', lights };
      const old = { ...letterBoard, borderFinish: lights };
      const preset = { id: '0123456789abcdef', name: 'Holiday', board: old };
      expect(readDashboardConfiguration(withBoard({ ...old, presets: [preset] }))?.moduleSettings.letterBoard)
        .toEqual({ ...festiveBoard, presets: [{ ...preset, board: festiveBoard }] });
      expect(readDashboardConfiguration(withBoard(festiveBoard))?.moduleSettings.letterBoard).toEqual(festiveBoard);
    }
    for (const font of ['sans', 'typewriter', 'skinny', 'handwritten']) {
      const styled = { ...letterBoard, font };
      expect(readDashboardConfiguration(withBoard(styled))?.moduleSettings.letterBoard).toEqual(styled);
    }
    for (const fontColor of ['black', 'white']) {
      const styled = { ...letterBoard, style: 'warm-gray', fontColor };
      expect(readDashboardConfiguration(withBoard(styled))?.moduleSettings.letterBoard).toEqual(styled);
    }
    for (const invalid of [{ theme: 'invalid' }, { lights: 'invalid' }, { fontColor: 'invalid' }, { font: 'invalid' }, { fontSize: 141 }, { fontSize: 80.5 }, { borderWidth: -1 }, { borderWidth: 201 }, { borderFinish: 'invalid' }]) {
      expect(readDashboardConfiguration(withBoard({ ...letterBoard, ...invalid }))).toBeNull();
    }
  });

  it('persists sleeve visibility independently of the Sonos dashboard layout', () => {
    const read = (showSleeves: unknown) => readDashboardConfiguration({
      ...defaultConfiguration,
      moduleSettings: { ...defaultConfiguration.moduleSettings, sonos: { layout: 'compact', showSleeves } },
    });
    expect(read(false)?.moduleSettings.sonos).toEqual({ layout: 'compact', showSleeves: false });
    expect(read(true)?.moduleSettings.sonos?.showSleeves).toBe(true);
    expect(read('false')).toBeNull();
  });

  it('preserves the saved Sonos layout and accepts layouts from before Sonos styling', () => {
    expect(readDashboardConfiguration(defaultConfiguration)).toBe(defaultConfiguration);
    const moduleSettings = { ...defaultConfiguration.moduleSettings, sonos: { layout: 'vinyl' } };
    expect(readDashboardConfiguration({ ...defaultConfiguration, moduleSettings })?.moduleSettings.sonos?.layout).toBe('vinyl');
    expect(readDashboardConfiguration({ ...defaultConfiguration, moduleSettings: { ...moduleSettings, sonos: { layout: 'unknown' } } })).toBeNull();
  });
  it('preserves dashboard climate and light selections and accepts layouts without them', () => {
    expect(readDashboardConfiguration(defaultConfiguration)).toBe(defaultConfiguration);
    const home = { readingId: 'climate.hall', lightIds: ['light.kitchen', 'light.office'] };
    const withHome = { ...defaultConfiguration, moduleSettings: { ...defaultConfiguration.moduleSettings, home } };
    expect(readDashboardConfiguration(withHome)?.moduleSettings.home).toEqual(home);
    const withHiddenGraph = { ...home, showThermostatHistory: false };
    expect(readDashboardConfiguration({ ...withHome, moduleSettings: { ...withHome.moduleSettings, home: withHiddenGraph } })
      ?.moduleSettings.home).toEqual(withHiddenGraph);

    for (const invalid of [
      { ...home, readingId: 'light.kitchen' },
      { ...home, lightIds: ['climate.hall'] },
      { ...home, lightIds: ['light.kitchen', 'light.kitchen'] },
      { ...home, showThermostatHistory: 'false' },
    ]) {
      expect(readDashboardConfiguration({ ...withHome, moduleSettings: { ...withHome.moduleSettings, home: invalid } })).toBeNull();
    }
  });

  it('adds Word of the Day hidden without disturbing saved cards', () => {
    const modules = defaultConfiguration.modules.filter(({ id }) => id !== 'word').reverse();
    expect(readDashboardConfiguration({ ...defaultConfiguration, modules })).toEqual({
      ...defaultConfiguration, modules: [...modules, { id: 'word', enabled: false, size: 'medium' }],
    });
  });

  it('adds Photos without changing saved modules or settings', () => {
    const modules = defaultConfiguration.modules.filter(({ id }) => id !== 'photos').reverse();
    expect(readDashboardConfiguration({ ...defaultConfiguration, modules })).toEqual({
      ...defaultConfiguration, modules: [...modules, { id: 'photos', enabled: false, size: 'tall' }],
    });
  });

  it.each(['small', 'medium', 'tall', 'wide'])('keeps the placement of a saved %s Photos card', size => {
    const modules = [...defaultConfiguration.modules].reverse().map(module =>
      module.id === 'photos' ? { ...module, enabled: true, size } : module);
    expect(readDashboardConfiguration({ ...defaultConfiguration, modules })?.modules).toEqual(
      modules.map(module => module.id === 'photos' ? { ...module, size: size === 'wide' ? 'wide' : 'tall' } : module));
  });

  it('adds Meals hidden and wide while preserving saved calendar settings and order', () => {
    const modules = defaultConfiguration.modules.filter(({ id }) => id !== 'meals').reverse();
    const agenda = { ...defaultConfiguration.moduleSettings.agenda, eventLimit: 1 };
    const saved = { ...defaultConfiguration, modules, moduleSettings: { ...defaultConfiguration.moduleSettings, agenda } };
    expect(readDashboardConfiguration(saved)).toEqual({
      ...saved, modules: [...modules, { id: 'meals', enabled: false, size: 'wide' }],
    });
  });

  it('moves a module to the target module position', () => {
    const reordered = moveModuleTo(defaultConfiguration.modules, 'countdown', { target: 'agenda', side: 'before' });
    expect(reordered.map((module) => module.id)).toEqual(['clock', 'weather', 'countdown', 'agenda', 'home', 'sonos', 'time-weather', 'meals', 'photos', 'word']);
  });

  it('inserts after a target and keeps hidden slots in place', () => {
    const modules = defaultConfiguration.modules.map((module) =>
      module.id === 'agenda' ? { ...module, enabled: false } : module,
    );
    const reordered = moveModuleTo(modules, 'weather', { target: 'home', side: 'after' });
    expect(reordered.map((module) => module.id)).toEqual(['clock', 'home', 'agenda', 'weather', 'countdown', 'sonos', 'time-weather', 'meals', 'photos', 'word']);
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
    expect(readDashboardConfiguration({ ...legacy, modules: modules.filter(({ id }) => id !== 'weather') })).toBeNull();
    const hiddenClock = {
      ...defaultConfiguration,
      modules: [...modules, { id: 'clock', enabled: false, size: 'small' }, { id: 'sonos', enabled: false, size: 'medium' }],
    };
    expect(readDashboardConfiguration(hiddenClock)).toBe(hiddenClock);
  });

  it('adds Time & Weather hidden to saved layouts without replacing Clock or Weather', () => {
    const modules = defaultConfiguration.modules.filter(({ id }) => id !== 'time-weather');
    expect(readDashboardConfiguration({ ...defaultConfiguration, modules })?.modules).toEqual([
      ...modules, { id: 'time-weather', enabled: false, size: 'wide' },
    ]);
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

});
