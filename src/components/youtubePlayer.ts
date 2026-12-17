import type { VideoCommand, VideoPlayerState } from '../domain/wallVideo';

type Player = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  mute(): void;
  unMute(): void;
  setVolume(volume: number): void;
  getVolume(): number;
  isMuted(): boolean;
  getDuration(): number;
  getCurrentTime(): number;
  getPlayerState(): number;
  destroy(): void;
};

type PlayerEvent = { target: Player };
type PlayerEvents = {
  onReady(event: PlayerEvent): void;
  onStateChange(event: PlayerEvent): void;
  onAutoplayBlocked(event: PlayerEvent): void;
  onError(): void;
};
type YouTubeApi = { Player: new (iframe: HTMLIFrameElement, options: { events: PlayerEvents }) => Player };
const youtubeWindow = window as Window & {
  YT?: YouTubeApi;
  onYouTubeIframeAPIReady?: () => void;
};
let pending: Promise<YouTubeApi> | undefined;

export function loadYouTubePlayer() {
  if (youtubeWindow.YT?.Player) return Promise.resolve(youtubeWindow.YT);
  if (pending) return pending;

  pending = new Promise<YouTubeApi>((resolve, reject) => {
    const script = document.createElement('script');
    const timer = window.setTimeout(fail, 8000);
    function cleanup() {
      window.clearTimeout(timer);
      delete youtubeWindow.onYouTubeIframeAPIReady;
      script.onerror = null;
    }
    function fail() {
      cleanup();
      script.remove();
      pending = undefined;
      reject(new Error('YouTube controls are unavailable.'));
    }
    youtubeWindow.onYouTubeIframeAPIReady = () => {
      const api = youtubeWindow.YT;
      if (!api?.Player) { fail(); return; }
      cleanup();
      resolve(api);
    };
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = fail;
    document.head.append(script);
  });
  return pending;
}

export function readYouTubePlayer(player: Player, autoplayBlocked: boolean): VideoPlayerState {
  const state = player.getPlayerState();
  const status = state === 1 ? 'playing' : state === 2 ? 'paused' : state === 3 ? 'buffering'
    : state === 0 ? 'ended' : autoplayBlocked ? 'autoplay-blocked' : 'ready';
  const volume = player.getVolume();
  const muted = player.isMuted();
  return Number.isFinite(volume) && typeof muted === 'boolean'
    ? { status, volume: Math.min(100, Math.max(0, Math.round(volume))), muted }
    : { status: 'loading' };
}

export function controlYouTubePlayer(player: Player, command: VideoCommand) {
  switch (command.action) {
    case 'seek': player.seekTo(command.seconds, true); break;
    case 'play': player.playVideo(); break;
    case 'pause': player.pauseVideo(); break;
    case 'mute': player.mute(); break;
    case 'unmute': player.unMute(); break;
    case 'volume': player.setVolume(command.level); break;
    case 'rewind': case 'forward': {
      const position = player.getCurrentTime();
      const duration = player.getDuration();
      if (!Number.isFinite(position) || !(duration > 0)) return;
      const offset = command.action === 'rewind' ? -15 : 15;
      player.seekTo(Math.min(duration, Math.max(0, position + offset)), true);
      break;
    }
  }
}
