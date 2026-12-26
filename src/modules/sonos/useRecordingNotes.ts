import { useEffect, useState } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import type { RecordingNotes, SonosState } from './types';

export function useRecordingNotes(track?: Extract<SonosState, { status: 'ready' }>) {
  const active = useWallPageActive();
  const id = track?.notesAvailable ? track.trackKey : undefined;
  // A station can keep the same transport URI across songs.
  const key = id && JSON.stringify([id, track?.musicRevision, track?.artist, track?.title, track?.playbackContext?.album]);
  const [result, setResult] = useState<{ key: string; notes: RecordingNotes }>();
  useEffect(() => {
    if (!active || !id || !key) return;
    const controller = new AbortController();
    const url = '/api/sonos?' + new URLSearchParams({ notes: id });
    let timer: ReturnType<typeof setTimeout>;
    async function load(trackKey: string, retry: boolean) {
      let notes: RecordingNotes;
      try {
        const response = await fetch(url, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(32_000)]),
        });
        if (!response.ok) throw new Error('Notes request failed');
        notes = await response.json();
      } catch {
        notes = { lookups: [{ source: 'Daylight', at: Date.now(), outcome: 'Failed' }] };
      }
      if (controller.signal.aborted) return;
      const failed = notes.lookups?.some(entry => entry.outcome === 'Failed' || entry.outcome === 'Rate limited');
      const complete = !notes.excerpt && !!(notes.article || notes.facts?.length);
      const retrying = retry && failed && !complete;
      setResult({ key: trackKey, notes: { ...notes, retrying } });
      if (retrying) timer = setTimeout(() => void load(trackKey, false), 15_000);
    }
    void load(key, true);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, id, key]);

  return result?.key === key ? result?.notes : undefined;
}

export function recordingCredit(notes?: RecordingNotes) {
  return notes?.note ?? (notes?.musician && notes.instrument
    ? `${notes.musician} plays ${notes.instrument} on this recording.` : undefined);
}
