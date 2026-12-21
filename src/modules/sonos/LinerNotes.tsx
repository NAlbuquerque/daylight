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
    const url = '/api/sonos?' + new URLSearchParams({ notes: key });
    let timer: ReturnType<typeof setTimeout>;
    async function load(trackKey: string, retry: boolean) {
      try {
        const response = await fetch(url, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(32_000)]),
        });
        if (response.status >= 500) throw new Error('Recording notes unavailable');
        if (!response.ok) return;
        const notes: RecordingNotes = await response.json();
        if (!controller.signal.aborted) setResult({ key: trackKey, notes });
      } catch {
        if (retry && !controller.signal.aborted) timer = setTimeout(() => void load(trackKey, false), 15_000);
      }
    }
    void load(key, true);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, key]);

  const notes = result?.key === key ? result?.notes : undefined;
  const { album, playlist, quality, service, year } = track.playbackContext ?? {};
  const credit = notes?.note ?? (notes?.musician && notes.instrument
    ? `${notes.musician} plays ${notes.instrument} on this recording.` : undefined);
  const source = [year, service, quality].filter(Boolean).join(' · ') || (album && (playlist || track.artist));
  const attribution = notes?.article ? 'Gemini · Wikipedia'
    : credit && notes?.year ? `First released in ${notes.year} · MusicBrainz`
    : credit || notes?.year ? 'MusicBrainz' : source;
  return <Panel as="article" className="sonos-notes" aria-label="Liner notes">
    <h2>Liner notes</h2>
    <div>{credit ? <p className="sonos-credit">{credit}</p>
      : notes?.year ? <p>{track.title} was first released in {notes.year}.</p>
      : <><small>{album ? 'From the album' : playlist ? 'From the playlist' : 'Performed by'}</small>
        <p>{album || playlist || track.artist}</p></>}
    </div>
    <small title={notes?.article}>{attribution}</small>
  </Panel>;
}
