import { useEffect, useState } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import { Panel } from '../../ui/Panel';
import type { RecordingNotes, SonosState } from './types';

export function LinerNotes({ track }: { track: Extract<SonosState, { status: 'ready' }> }) {
  const active = useWallPageActive();
  const key = track.notesAvailable ? track.trackKey : undefined;
  const [result, setResult] = useState<{ key: string; notes: RecordingNotes }>();
  useEffect(() => {
    if (!active || !key) return;
    const controller = new AbortController();
    void fetch('/api/sonos?' + new URLSearchParams({ notes: key }), {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]),
    }).then(async response => {
      if (!response.ok) return;
      const notes: RecordingNotes = await response.json();
      if (!controller.signal.aborted) setResult({ key, notes });
    }).catch(() => { /* The album and playback source are available locally. */ });
    return () => controller.abort();
  }, [active, key]);

  const notes = result?.key === key ? result?.notes : undefined;
  const { album, playlist, quality, service, year } = track.playbackContext ?? {};
  const credit = notes?.musician && notes.instrument;
  const source = [year, service, quality].filter(Boolean).join(' · ') || (album && (playlist || track.artist));
  const attribution = notes?.year ? `First released in ${notes.year} · MusicBrainz` : credit ? 'MusicBrainz' : source;
  return <Panel as="article" className="sonos-notes" aria-label="Liner notes">
    <h2>Liner notes</h2>
    <div>{credit ? <p>{notes.musician} plays {notes.instrument} on this recording.</p>
      : <><small>{album ? 'From the album' : playlist ? 'From the playlist' : 'Performed by'}</small>
        <p>{album || playlist || track.artist}</p></>}
    </div>
    <small>{attribution}</small>
  </Panel>;
}
