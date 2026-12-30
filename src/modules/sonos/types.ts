export const sonosActions = ['Play', 'Pause', 'Previous', 'Next'] as const;
export type SonosAction = (typeof sonosActions)[number];

export type SonosLayout = 'compact' | 'vinyl';
export type SonosFavorite = {
  id: string;
  title: string;
  artwork?: string;
  playable: boolean;
  queueable?: boolean;
  kind?: 'Album' | 'Station' | 'Playlist' | 'Track';
  service?: string;
  creator?: string;
  album?: string;
  year?: string;
  genre?: string;
  description?: string;
};
export type SonosFavorites = { status: 'ready'; items: SonosFavorite[] } | { status: 'unavailable' };
export interface SonosFavoriteControls {
  list?: SonosFavorites;
  library?: import('./library.ts').LibraryControls;
  enqueue: (id: string) => Promise<boolean>;
  play: (id: string) => Promise<boolean>;
}
export type SonosRoom = { id: string; name: string; model?: string; volume?: number };
export type SonosRoomGroup = { id: string; members: string[] };
export type SonosSystem = { selected: string; groups: SonosRoomGroup[]; rooms: SonosRoom[] };
export type SonosRoomControls = {
  system?: SonosSystem;
  volumesReady?: boolean;
  setVolumesVisible?: (visible: boolean) => void;
  selectRoom: (room: string) => void;
  applyRooms: (group: string, expected: string[], rooms: string[]) => Promise<boolean>;
};
export type SonosQueueTrack = { number: number; key: string; title: string; artist?: string; artwork?: string };
export type SonosQueue = { status: 'ready'; tracks: SonosQueueTrack[]; total: number; current?: number; shuffle?: boolean }
  | { status: 'unavailable' | 'unsupported' };
export const sonosQueuePageSize = 30;
export type SonosCommand = SonosAction | { volume: number; room?: string } | { mute: boolean } | { shuffle: boolean } | { seek: number; trackKey: string } | { queueTrack: number; queueKey: string };
export interface SonosControls {
  pending: boolean;
  changingTrack?: boolean;
  error: string;
  send: (command: SonosCommand) => Promise<void>;
}

export interface SonosPlaybackContext {
  album?: string;
  year?: string;
  playlist?: string;
  service?: string;
  quality?: 'Lossless';
}

export type SleeveArt = { format?: 'Vinyl' | 'CD' | 'Cassette'; front?: string; back?: string; label?: string };
export type SleeveFact = { topic: 'Artist' | 'Charts' | 'Behind the music'; text: string; article: string };
export type NotesLookup = {
  source: 'MusicBrainz' | 'Wikipedia' | 'Gemini' | 'Daylight';
  at: number;
  cached?: boolean;
  outcome: 'Credits found' | 'Release date only' | 'No match' | 'No verified notes' | 'Notes found' | 'Failed' | 'Rate limited';
};
export type RecordingNotes = {
  lookups?: NotesLookup[];
  retrying?: boolean;
  facts?: SleeveFact[];
  excerpt?: boolean;
  credits?: string[];
  additionalCredits?: string[];
  dates?: { role: 'Recorded' | 'Produced'; begin: string; end?: string }[];
  released?: string;
  article?: string;
  note?: string;
  year?: string;
  musician?: string;
  instrument?: string;
};

export type SonosState =
  | { status: 'disabled' | 'unavailable' }
  | { status: 'ready'; rooms: string[]; transport: string; musicRevision?: number; notesAvailable?: boolean; sleeveAvailable?: boolean; title: string; artist: string; artwork?: string; playbackContext?: SonosPlaybackContext; volume?: number; muted?: boolean; trackKey?: string; progress?: { elapsed: number; duration: number }; system?: SonosSystem };
