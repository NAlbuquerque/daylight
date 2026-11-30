export const sonosActions = ['Play', 'Pause', 'Previous', 'Next'] as const;
export type SonosAction = (typeof sonosActions)[number];

export type SonosState =
  | { status: 'disabled' | 'unavailable' }
  | { status: 'ready'; rooms: string[]; transport: string; title: string; artist: string; artwork?: string };
