import { Lock, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { VideoVolume } from './VideoVolume';
import type { VideoCommand, VideoRemoteState } from '../domain/wallVideo';
import { Button } from '../ui/Controls';
import { Panel } from '../ui/Panel';
import { AdminUnlockDialog } from './AdminUnlockDialog';
import { SendWallVideo } from './SendWallVideo';
import { useAdminAccess } from './useAdminAccess';
import './phone-console.css';

const endpoint = '/api/wall-video?view=remote';

const statusMessages = {
  waiting: 'Close Settings or the open camera view on the wall to start the video.',
  loading: 'Loading the wall video…',
  unavailable: 'YouTube playback or remote controls are unavailable for this video.',
  'autoplay-blocked': 'Press Play on the wall to start playback.',
  ready: 'Ready to play',
  playing: 'Playing',
  paused: 'Paused',
  buffering: 'Buffering…',
  ended: 'Video ended',
};

export function VideoRemote() {
  const { admin, checked, prompt, setUnlocked } = useAdminAccess();
  const { configured, unlocked, requestUnlock } = admin;
  useEffect(() => {
    if (checked && configured && !unlocked) requestUnlock();
  }, [checked, configured, unlocked, requestUnlock]);

  return <main className="phone-console">
    <header className="phone-console-header">
      <div><h1>Video</h1><p>Daylight wall remote</p></div>
      {unlocked && <Button variant="quiet" shape="circle" aria-label="Lock Daylight" onClick={admin.lock}>
        <Lock size={19} aria-hidden="true" />
      </Button>}
    </header>
    {admin.error && <p role="alert" className="phone-console-error">{admin.error}</p>}
    {checked && configured && unlocked ? <UnlockedRemote setUnlocked={setUnlocked} /> :
      <Panel className="phone-console-panel">
        {!checked ? <p role="status">Checking access…</p> : configured
          ? <Button variant="primary" onClick={() => requestUnlock()}>Unlock with PIN</Button>
          : <p>Set an edit PIN on the Pi to enable the video remote.</p>}
      </Panel>}
    <AdminUnlockDialog prompt={prompt} />
  </main>;
}

function UnlockedRemote({ setUnlocked }: { setUnlocked: (unlocked: boolean) => void }) {
  const [state, setState] = useState<VideoRemoteState>();
  const [available, setAvailable] = useState(true);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const request = useRef<AbortController | null>(null);
  const queuedVolume = useRef<{ playbackId: string; level: number } | null>(null);

  useEffect(() => {
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    function sync() {
      controller?.abort();
      clearTimeout(timer);
      if (document.hidden) return;
      controller = new AbortController();
      const { signal } = controller;
      async function poll() {
        try {
          const response = await fetch(endpoint, { signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]) });
          if (signal.aborted) return;
          if (response.status === 401) { setUnlocked(false); return; }
          if (!response.ok) throw new Error();
          const snapshot = await response.json() as VideoRemoteState;
          if (signal.aborted) return;
          setState(snapshot);
          setAvailable(true);
        } catch {
          if (!signal.aborted) setAvailable(false);
        }
        if (!signal.aborted) timer = setTimeout(poll, 1500);
      }
      void poll();
    }

    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      controller?.abort();
      clearTimeout(timer);
      request.current?.abort();
    };
  }, [setUnlocked]);

  function send(command: VideoCommand) {
    const playbackId = state?.playbackId;
    if (!available || !playbackId) return;
    if (request.current) {
      if (command.action === 'volume') queuedVolume.current = { playbackId, level: command.level };
      return;
    }
    void deliver(playbackId, command);
  }

  async function deliver(playbackId: string, command: VideoCommand) {
    const controller = new AbortController();
    request.current = controller;
    setSending(true);
    setError('');
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playbackId, command }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
      });
      if (response.status === 401) { queuedVolume.current = null; setUnlocked(false); return; }
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || 'Could not send the video control.');
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error && error.name === 'Error'
        ? error.message : 'Could not confirm delivery to the wall.');
    } finally {
      request.current = null;
      const next = queuedVolume.current;
      queuedVolume.current = null;
      if (!controller.signal.aborted) {
        if (next) void deliver(next.playbackId, { action: 'volume', level: next.level });
        else setSending(false);
      }
    }
  }

  const player = available ? state?.player : null;
  const adjustable = player && 'volume' in player;
  const status = !available ? 'Daylight is unreachable.' : !state ? 'Connecting to the wall…' :
    !state.connected ? 'Open Daylight on the Pi wall to connect.' :
      player ? statusMessages[player.status] : 'No video is open on the wall.';
  return <>
    <SendWallVideo onLocked={() => setUnlocked(false)} />
    <Panel as="section" className="phone-console-panel" aria-labelledby="video-controls-heading">
      <h2 id="video-controls-heading">Playback</h2>
      <p role="status">{status}</p>
      <div className="video-remote-buttons" role="group" aria-label="Playback controls">
        <Button variant={player?.status === 'playing' ? 'secondary' : 'primary'} disabled={!adjustable || sending || player.status === 'playing'} onClick={() => void send({ action: 'play' })}>
          <Play size={20} aria-hidden="true" /> Play
        </Button>
        <Button variant={player?.status === 'playing' ? 'primary' : 'secondary'} disabled={!adjustable || sending || player.status === 'paused' || player.status === 'ended'} onClick={() => void send({ action: 'pause' })}>
          <Pause size={20} aria-hidden="true" /> Pause
        </Button>
        <Button disabled={!adjustable || sending} onClick={() => void send({ action: 'rewind' })}>
          <RotateCcw size={20} aria-hidden="true" /> Rewind 15s
        </Button>
        <Button disabled={!adjustable || sending} onClick={() => void send({ action: 'forward' })}>
          <RotateCw size={20} aria-hidden="true" /> Forward 15s
        </Button>
      </div>
      <div className="video-remote-volume">
        <VideoVolume key={state?.playbackId} volume={adjustable ? player.volume : undefined}
          onSetVolume={(level) => send({ action: 'volume', level })} />
        <Button disabled={!adjustable || sending} onClick={() => void send({ action: adjustable && player.muted ? 'unmute' : 'mute' })}>
          {adjustable && player.muted ? <><Volume2 size={20} aria-hidden="true" /> Unmute</> : <><VolumeX size={20} aria-hidden="true" /> Mute</>}
        </Button>
      </div>
      {error && <p role="alert" className="phone-console-error">{error}</p>}
    </Panel>
  </>;
}
