import { ArrowUpRight, Minus, Music2, Pause, Play, Plus, SkipBack, SkipForward } from 'lucide-react';
import { useId, useState } from 'react';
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

function PlaybackControls({ state, pending, send }: Pick<SonosControls, 'pending' | 'send'> & { state: ReadySonos }) {
  const playing = state.transport === 'PLAYING';
  const volume = state.volume;
  return (
    <div className="sonos-playback">
      <div className="sonos-controls" role="group" aria-label="Sonos playback">
        <Button aria-label="Previous track" disabled={pending} onClick={() => void send('Previous')}><SkipBack aria-hidden="true" /></Button>
        <Button aria-label={playing ? 'Pause' : 'Play'} variant="primary" disabled={pending || state.transport === 'TRANSITIONING'}
          onClick={() => void send(playing ? 'Pause' : 'Play')}>
          {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </Button>
        <Button aria-label="Next track" disabled={pending} onClick={() => void send('Next')}><SkipForward aria-hidden="true" /></Button>
      </div>
      {volume !== undefined && (
        <div className="sonos-volume" role="group" aria-label="Group volume">
          <Button aria-label="Lower volume" disabled={pending || volume === 0}
            onClick={() => void send({ volume: Math.max(0, volume - 5) })}><Minus size={18} aria-hidden="true" /></Button>
          <output aria-label="Volume level">{volume}%</output>
          <Button aria-label="Raise volume" disabled={pending || volume === 100}
            onClick={() => void send({ volume: Math.min(100, volume + 5) })}><Plus size={18} aria-hidden="true" /></Button>
        </div>
      )}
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
        <h2>Sonos</h2>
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
        <h1 id="sonos-heading">Sonos</h1>
        <Artwork key={ready?.artwork} url={ready?.artwork} />
        {ready ? (
          <>
            <p className="sonos-rooms">{ready.rooms.join(' · ')}</p>
            <h2>{playbackTitle(ready)}</h2>
            {ready.artist && <p>{ready.artist}</p>}
            <PlaybackControls state={ready} pending={pending} send={send} />
          </>
        ) : <p role="status">{!state ? 'Connecting to Sonos…' : 'Sonos is unavailable. Check that the speaker is on your home network.'}</p>}
        {error && <p role="alert">{error}</p>}
      </Panel>
    </section>
  );
}
