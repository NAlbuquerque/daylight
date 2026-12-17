export type WallVideo = { id: string; playbackId: string; start?: number };

export type VideoPlayerState =
  | { status: 'waiting' | 'loading' | 'unavailable' }
  | { status: 'playing' | 'paused' | 'ready' | 'autoplay-blocked' | 'buffering' | 'ended'; volume: number; muted: boolean; position?: number; duration?: number };

export type VideoRemoteState = {
  connected: boolean;
  playbackId?: string;
  videoId?: string;
  title?: string;
  player: VideoPlayerState | null;
};

export type VideoCommand =
  | { action: 'play' | 'pause' | 'rewind' | 'forward' | 'mute' | 'unmute' | 'close' }
  | { action: 'seek'; seconds: number }
  | { action: 'volume'; level: number };

function validSeconds(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function validVolume(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}

export function parseVideoCommand(value: unknown): VideoCommand | undefined {
  if (typeof value !== 'object' || !value || !('action' in value)) return;
  switch (value.action) {
    case 'play': case 'pause': case 'rewind': case 'forward': case 'mute': case 'unmute': case 'close':
      return { action: value.action };
    case 'seek':
      if ('seconds' in value && validSeconds(value.seconds)) return { action: 'seek', seconds: value.seconds };
      return;
    case 'volume':
      if ('level' in value && validVolume(value.level)) return { action: 'volume', level: value.level };
  }
}

export function parseVideoPlayerState(value: unknown): VideoPlayerState | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'object' || !value || !('status' in value)) return;
  switch (value.status) {
    case 'waiting': case 'loading': case 'unavailable':
      return { status: value.status };
    case 'playing': case 'paused': case 'ready': case 'autoplay-blocked': case 'buffering': case 'ended':
      if ('volume' in value && validVolume(value.volume) && 'muted' in value && typeof value.muted === 'boolean') {
        return { status: value.status, volume: value.volume, muted: value.muted,
          position: 'position' in value && validSeconds(value.position) ? value.position : undefined,
          duration: 'duration' in value && validSeconds(value.duration) ? value.duration : undefined };
      }
  }
}

export type CastSettings = {
  enabled: boolean;
  name: string;
  revision: number;
  status?: 'off' | 'waiting' | 'starting' | 'ready' | 'failed';
};
