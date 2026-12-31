export const moduleSizes = ['small', 'medium', 'tall', 'wide'] as const;
export type ModuleSize = (typeof moduleSizes)[number];

export const moduleCatalog = {
  clock: { label: 'Clock', defaultSize: 'wide' },
  weather: { label: 'Weather', defaultSize: 'wide' },
  agenda: { label: 'Calendar', defaultSize: 'wide' },
  home: { label: 'Indoor climate & lights', defaultSize: 'medium' },
  countdown: { label: 'Countdown', defaultSize: 'medium' },
  sonos: { label: 'Sonos', defaultSize: 'medium' },
  'time-weather': { label: 'Time & Weather', defaultSize: 'wide' },
  meals: { label: 'Meals', defaultSize: 'wide' },
  photos: { label: 'Photos', defaultSize: 'tall' },
  word: { label: 'Word of the Day', defaultSize: 'medium' },
} as const satisfies Record<string, { label: string; defaultSize: ModuleSize }>;

export type ModuleId = keyof typeof moduleCatalog;
export const moduleIds = Object.keys(moduleCatalog) as ModuleId[];

export function sizesForModule(id: ModuleId): readonly ModuleSize[] {
  return id === 'photos' ? ['tall', 'wide'] : moduleSizes;
}
