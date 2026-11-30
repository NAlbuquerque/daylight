import { ArrowUpRight, Music2, Pause, Play, SkipBack, SkipForward, Speaker, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import type { SonosControls, SonosState } from './types';
import './sonos.css';

function Artwork({ url }: { url?: string }) {
  const [failed, setFailed] = useState(false);
  return url && !failed
    ? <img className="sonos-art" src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    : <Music2 className="sonos-art" aria-hidden="true" />;
}

function playbackTitle(state: Extract<SonosState, { status: 'ready' }>) {
  if (state.title) return state.title;
  switch (state.transport) {
    case 'PLAYING': return 'Playing audio';
    case 'TRANSITIONING': return 'Loading audio…';
    case 'PAUSED_PLAYBACK': return 'Paused';
    case 'STOPPED':
    case 'NO_MEDIA_PRESENT': return 'Nothing playing';
    default: return 'Playback status unavailable';
  }
}

type ReadySonos = Extract<SonosState, { status: 'ready' }>;

function GroupVolume({ volume, pending, send }: Pick<SonosControls, 'pending' | 'send'> & { volume: number }) {
  const slider = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<number>();
  const level = draft ?? volume;

  useEffect(() => {
    const input = slider.current;
    if (!input) return;
    // Native change fires when a range drag is committed, and on keyboard adjustments.
    function commit(event: Event) {
      const next = (event.currentTarget as HTMLInputElement).valueAsNumber;
      if (next === volume) {
        setDraft(undefined);
        return;
      }
      void send({ volume: next }).finally(() => setDraft(undefined));
    }
    input.addEventListener('change', commit);
    return () => input.removeEventListener('change', commit);
  }, [send, volume]);

  return (
    <div className="sonos-volume">
      {level === 0 ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
      <input ref={slider} type="range" min={0} max={100} value={level} disabled={pending}
        aria-label="Group volume" aria-valuetext={`${level}%`}
        onInput={(event) => setDraft(event.currentTarget.valueAsNumber)}
        onPointerCancel={() => setDraft(undefined)} />
      <span className="sonos-volume-level" aria-hidden="true">{level}%</span>
    </div>
  );
}

function clockTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

function TrackProgress({ elapsed, duration }: NonNullable<ReadySonos['progress']>) {
  return (
    <div className="sonos-progress">
      <progress aria-label="Track progress" value={elapsed} max={duration} />
      <div className="sonos-progress-times" aria-hidden="true">
        <span>{clockTime(elapsed)}</span>
        <span>−{clockTime(duration - elapsed)}</span>
      </div>
    </div>
  );
}

function PlaybackControls({ state, pending, send, showProgress }: Pick<SonosControls, 'pending' | 'send'> & {
  state: ReadySonos;
  showProgress?: boolean;
}) {
  const playing = state.transport === 'PLAYING';
  return (
    <div className="sonos-playback">
      {showProgress && state.progress && <TrackProgress {...state.progress} />}
      <div className="sonos-controls" role="group" aria-label="Sonos playback">
        <Button variant="quiet" aria-label="Previous track" disabled={pending} onClick={() => void send('Previous')}><SkipBack aria-hidden="true" /></Button>
        <Button className="sonos-play-toggle" aria-label={playing ? 'Pause' : 'Play'} variant="primary" disabled={pending || state.transport === 'TRANSITIONING'}
          onClick={() => void send(playing ? 'Pause' : 'Play')}>
          {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </Button>
        <Button variant="quiet" aria-label="Next track" disabled={pending} onClick={() => void send('Next')}><SkipForward aria-hidden="true" /></Button>
      </div>
      {state.volume !== undefined && <GroupVolume volume={state.volume} pending={pending} send={send} />}
    </div>
  );
}

export function SonosCard({ state, onOpen, controls }: { state?: SonosState; onOpen?: () => void; controls?: SonosControls }) {
  const [expanded, setExpanded] = useState(false);
  const controlId = useId();
  const ready = state?.status === 'ready' ? state : undefined;
  const title = ready ? playbackTitle(ready) : state?.status === 'unavailable' ? 'Sonos unavailable'
    : state?.status === 'disabled' ? 'Available on the configured wall' : 'Connecting…';
  return (
    <Panel as="article" className="module sonos-card" data-expanded={expanded && !!controls}>
      <Artwork key={ready?.artwork} url={ready?.artwork} />
      <div className="sonos-card-copy">
        <h2><span className="sonos-wordmark" role="img" aria-label="Sonos" /></h2>
        <p>{title}</p>
        {ready?.artist && <small>{ready.artist}</small>}
      </div>
      {controls && <Button variant="quiet" className="ui-module-trigger sonos-card-open"
        aria-label={expanded ? 'Hide Sonos controls' : 'Show Sonos controls'} aria-expanded={expanded}
        aria-controls={controlId} onClick={() => setExpanded((open) => !open)} />}
      <div id={controlId} className="sonos-card-controls" hidden={!expanded || !controls}>
        {controls && ready && <PlaybackControls state={ready} {...controls} />}
        {controls?.error && <small role="alert">{controls.error}</small>}
        {onOpen && <Button variant="quiet" className="sonos-card-full" aria-label="Open Sonos app" onClick={onOpen}>
          <ArrowUpRight size={18} aria-hidden="true" />
        </Button>}
      </div>
    </Panel>
  );
}

export function Sonos({ state, pending, error, send }: SonosControls & { state?: SonosState }) {
  const ready = state?.status === 'ready' ? state : undefined;
  return (
    <section className="sonos-app" aria-labelledby="sonos-heading">
      <Panel className="sonos-player">
        <h1 id="sonos-heading"><span className="sonos-wordmark" role="img" aria-label="Sonos" /></h1>
        <Artwork key={ready?.artwork} url={ready?.artwork} />
        {ready ? (
          <>
            <div className="sonos-track">
              <h2>{playbackTitle(ready)}</h2>
              {ready.artist && <p>{ready.artist}</p>}
            </div>
            <PlaybackControls state={ready} pending={pending} send={send} showProgress />
            {ready.rooms.length > 0 && <p className="sonos-rooms"><Speaker size={18} aria-hidden="true" />{ready.rooms.join(' · ')}</p>}
          </>
        ) : <p role="status">{!state ? 'Connecting to Sonos…' : 'Sonos is unavailable. Check that the speaker is on your home network.'}</p>}
        {error && <p role="alert">{error}</p>}
      </Panel>
    </section>
  );
}
