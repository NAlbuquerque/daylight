export const sonosActions = ['Play', 'Pause', 'Previous', 'Next'] as const;
export type SonosAction = (typeof sonosActions)[number];

export type SonosLayout = 'compact' | 'vinyl';
export type SonosFavorite = { id: string; title: string; artwork?: string; playable: boolean };
export type SonosFavorites = { status: 'ready'; items: SonosFavorite[] } | { status: 'unavailable' };
export interface SonosFavoriteControls {
  list?: SonosFavorites;
  play: (id: string) => Promise<boolean>;
}
export type SonosRoom = { id: string; name: string; volume?: number };
export type SonosRoomGroup = { id: string; members: string[] };
export type SonosSystem = { selected: string; groups: SonosRoomGroup[]; rooms: SonosRoom[] };
export type SonosRoomControls = {
  system?: SonosSystem;
  selectRoom: (room: string) => void;
  applyRooms: (group: string, expected: string[], rooms: string[]) => Promise<boolean>;
};
export type SonosCommand = SonosAction | { volume: number; room?: string } | { mute: boolean } | { seek: number; trackKey: string };
export interface SonosControls {
  pending: boolean;
  error: string;
  send: (command: SonosCommand) => Promise<void>;
}

export interface SonosPlaybackContext {
  album?: string;
  playlist?: string;
  service?: string;
  quality?: 'Lossless';
}

export type SonosState =
  | { status: 'disabled' | 'unavailable' }
  | { status: 'ready'; rooms: string[]; transport: string; title: string; artist: string; artwork?: string; playbackContext?: SonosPlaybackContext; volume?: number; muted?: boolean; trackKey?: string; progress?: { elapsed: number; duration: number }; system?: SonosSystem };
