import { Music2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { useState } from 'react';
import type { useSonos } from './useSonos';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import type { SonosState } from './types';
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

export function SonosCard({ state, onOpen }: { state?: SonosState; onOpen?: () => void }) {
  const ready = state?.status === 'ready' ? state : undefined;
  const title = ready ? playbackTitle(ready) : state?.status === 'unavailable' ? 'Sonos unavailable'
    : state?.status === 'disabled' ? 'Available on the configured wall' : 'Connecting…';
  return (
    <Panel as="article" className="module sonos-card">
      <Artwork key={ready?.artwork} url={ready?.artwork} />
      <div className="sonos-card-copy">
        <h2>Sonos</h2>
        <p>{title}</p>
        {ready?.artist && <small>{ready.artist}</small>}
      </div>
      {onOpen && <Button variant="quiet" className="sonos-card-open" aria-label="Open Sonos" onClick={onOpen} />}
    </Panel>
  );
}

export function Sonos({ state, pending, error, send }: ReturnType<typeof useSonos>) {
  const ready = state?.status === 'ready' ? state : undefined;
  const playing = ready?.transport === 'PLAYING';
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
            <div className="sonos-controls" role="group" aria-label="Sonos playback">
              <Button aria-label="Previous track" disabled={pending} onClick={() => void send('Previous')}><SkipBack aria-hidden="true" /></Button>
              <Button aria-label={playing ? 'Pause' : 'Play'} variant="primary" disabled={pending || ready.transport === 'TRANSITIONING'}
                onClick={() => void send(playing ? 'Pause' : 'Play')}>
                {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
              </Button>
              <Button aria-label="Next track" disabled={pending} onClick={() => void send('Next')}><SkipForward aria-hidden="true" /></Button>
            </div>
          </>
        ) : <p role="status">{!state ? 'Connecting to Sonos…' : 'Sonos is unavailable. Check that the speaker is on your home network.'}</p>}
        {error && <p role="alert">{error}</p>}
      </Panel>
    </section>
  );
}
