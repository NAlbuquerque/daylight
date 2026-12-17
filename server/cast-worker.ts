import { castFetch } from './cast-fetch.ts';
import { parentPort, workerData } from 'node:worker_threads';
import Receiver, { Constants, DataStore, Player, type Volume } from 'yt-cast-receiver';
import type { VideoPlayerState } from '../src/domain/wallVideo.ts';
import type { CastMessage } from './cast.ts';

const port = parentPort!;
function send(message: CastMessage) { port.postMessage(message); }
const states = Constants.PLAYER_STATUSES;

class WallPlayer extends Player {
  private volume = { level: 100, muted: false };
  private position = 0;
  private duration = 0;
  private ended = false;

  async doPlay(video: { id: string }, position: number) {
    this.position = position;
    this.duration = 0;
    this.ended = false;
    send({ id: video.id, position });
    return true;
  }
  async doStop() { send({ command: { action: 'close' } }); return true; }
  async doPause() { send({ command: { action: 'pause' } }); return true; }
  async doResume() { send({ command: { action: 'play' } }); return true; }
  async doSeek(seconds: number) {
    this.position = seconds;
    send({ command: { action: 'seek', seconds } });
    return true;
  }
  async doSetVolume(volume: Volume) {
    this.volume = volume;
    send({ command: { action: 'volume', level: Math.round(volume.level) } });
    send({ command: { action: volume.muted ? 'mute' : 'unmute' } });
    return true;
  }
  async doGetVolume() { return this.volume; }
  async doGetPosition() { return this.position; }
  async doGetDuration() { return this.duration; }

  async update(player: VideoPlayerState | null) {
    if (!player || player.status === 'unavailable') return this.notifyExternalStateChange(states.STOPPED);
    if (!('volume' in player)) return;
    const changed = this.volume.level !== player.volume || this.volume.muted !== player.muted ||
      this.duration !== player.duration || Math.abs(this.position - (player.position ?? 0)) > 6;
    this.volume = { level: player.volume, muted: player.muted };
    this.position = player.position ?? 0;
    this.duration = player.duration ?? 0;
    if (player.status === 'ended') {
      if (!this.ended) {
        this.ended = true;
        await this.next();
      }
      return;
    }
    const status = player.status === 'paused' || player.status === 'autoplay-blocked' ? states.PAUSED
      : player.status === 'playing' ? states.PLAYING : states.LOADING;
    if (changed || this.status !== status) await this.notifyExternalStateChange(status);
  }
}

// DIAL needs an app PID. Keep it and YouTube session data in memory only.
class SessionStore extends DataStore {
  private values = new Map<string, unknown>();
  async set<T>(key: string, value: T) { this.values.set(key, value); }
  async get<T>(key: string) { return (this.values.get(key) as T | undefined) ?? null; }
}

globalThis.fetch = castFetch(fetch);
const player = new WallPlayer();
const receiver = new Receiver(player, {
  device: { name: workerData, screenName: workerData },
  dial: { port: 4174 }, dataStore: new SessionStore(), logLevel: 'none',
  app: { enableAutoplayOnConnect: false },
});
receiver.on('error', () => console.warn('YouTube casting encountered a connection error.'));
receiver.on('terminate', () => process.exit(1));
port.on('message', (playerState) => void player.update(playerState));
await receiver.start();
send({ ready: true });
