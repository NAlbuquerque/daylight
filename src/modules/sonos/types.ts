export const sonosActions = ['Play', 'Pause', 'Previous', 'Next'] as const;
export type SonosAction = (typeof sonosActions)[number];

export type SonosCommand = SonosAction | { volume: number };
export interface SonosControls {
  pending: boolean;
  error: string;
  send: (command: SonosCommand) => Promise<void>;
}

export type SonosState =
  | { status: 'disabled' | 'unavailable' }
  | { status: 'ready'; rooms: string[]; transport: string; title: string; artist: string; artwork?: string; volume?: number; progress?: { elapsed: number; duration: number } };
