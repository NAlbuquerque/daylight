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
    if (!player || player.status === 'unavailable') {
      send({ notify: states.STOPPED, position: this.position });
      return this.notifyExternalStateChange(states.STOPPED);
    }
    if (!('volume' in player)) return;
    const changed = this.volume.level !== player.volume || this.volume.muted !== player.muted ||
      this.duration !== player.duration || Math.abs(this.position - (player.position ?? 0)) > 6;
    this.volume = { level: player.volume, muted: player.muted };
    this.position = player.position ?? 0;
    this.duration = player.duration ?? 0;
    if (player.status === 'ended') {
      if (!this.ended) {
        this.ended = true;
        send({ event: 'advancing queue' });
        await this.next();
      }
      return;
    }
    const status = player.status === 'paused' || player.status === 'autoplay-blocked' ? states.PAUSED
      : player.status === 'playing' ? states.PLAYING : states.LOADING;
    if (changed || this.status !== status) {
      send({ notify: status, position: this.position });
      await this.notifyExternalStateChange(status);
    }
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
  dial: { port: 4174 }, dataStore: new SessionStore(), logLevel: 'error',
  // The library catches outbound failures internally. Never forward its raw payloads.
  logger: {
    error(message: unknown) {
      if (message === '[yt-cast-receiver] Caught error sending message:') send({ event: 'message delivery failed' });
    },
    warn() {}, info() {}, debug() {}, setLevel() {},
  },
  app: {
    enableAutoplayOnConnect: false,
    // The wall streams independently. Losing the phone should only remove its controls.
    resetPlayerOnDisconnectPolicy: Constants.RESET_PLAYER_ON_DISCONNECT_POLICIES.ALL_EXPLICITLY_DISCONNECTED,
  },
});
receiver.on('senderConnect', () => send({ event: 'sender connected' }));
receiver.on('senderDisconnect', (_, implicit) => send({ event: implicit ? 'sender lost' : 'sender disconnected' }));
receiver.on('error', () => send({ event: 'connection error' }));
receiver.on('terminate', () => {
  send({ event: 'receiver terminated' });
  process.exit(1);
});
port.on('message', (playerState) => void player.update(playerState).catch((error) => {
  send({ event: 'state update failed' });
  throw error;
}));
await receiver.start();
send({ ready: true });
