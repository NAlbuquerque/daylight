export type WallVideo = { id: string; playbackId: string };

export type VideoPlayerState =
  | { status: 'waiting' | 'loading' | 'unavailable' }
  | { status: 'playing' | 'paused' | 'ready' | 'autoplay-blocked' | 'buffering' | 'ended'; volume: number; muted: boolean };

export type VideoRemoteState = {
  connected: boolean;
  playbackId?: string;
  videoId?: string;
  title?: string;
  player: VideoPlayerState | null;
};

export type VideoCommand =
  | { action: 'play' | 'pause' | 'rewind' | 'forward' | 'mute' | 'unmute' | 'close' }
  | { action: 'volume'; level: number };

function validVolume(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}

export function parseVideoCommand(value: unknown): VideoCommand | undefined {
  if (typeof value !== 'object' || !value || !('action' in value)) return;
  switch (value.action) {
    case 'play': case 'pause': case 'rewind': case 'forward': case 'mute': case 'unmute': case 'close':
      return { action: value.action };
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
        return { status: value.status, volume: value.volume, muted: value.muted };
      }
  }
}
