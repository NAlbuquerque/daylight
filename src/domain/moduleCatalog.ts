export const moduleSizes = ['small', 'medium', 'tall', 'wide'] as const;
export type ModuleSize = (typeof moduleSizes)[number];

export const moduleCatalog = {
  clock: { label: 'Clock', defaultSize: 'wide' },
  weather: { label: 'Weather', defaultSize: 'wide' },
  agenda: { label: 'Calendar', defaultSize: 'wide' },
  home: { label: 'Home controls', defaultSize: 'medium' },
  countdown: { label: 'Countdown', defaultSize: 'medium' },
  sonos: { label: 'Sonos', defaultSize: 'medium' },
} as const satisfies Record<string, { label: string; defaultSize: ModuleSize }>;

export type ModuleId = keyof typeof moduleCatalog;
export const moduleIds = Object.keys(moduleCatalog) as ModuleId[];
