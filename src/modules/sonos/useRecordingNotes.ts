import { useEffect, useState } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import type { RecordingNotes, SonosState } from './types';

export function useRecordingNotes(track?: Extract<SonosState, { status: 'ready' }>, expanded = false) {
  const active = useWallPageActive();
  const key = track?.notesAvailable ? track.trackKey : undefined;
  const [result, setResult] = useState<{ key: string; notes: RecordingNotes; failed?: boolean }>();
  const cached = expanded && !!key && result?.key === key && !result.failed;
  useEffect(() => {
    if (!active || !key || cached) return;
    const controller = new AbortController();
    const url = '/api/sonos?' + new URLSearchParams({ notes: key, ...(expanded && { expanded: '1' }) });
    let timer: ReturnType<typeof setTimeout>;
    async function load(trackKey: string, retry: boolean) {
      try {
        const response = await fetch(url, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(32_000)]),
        });
        if (!response.ok) throw new Error('Notes request failed');
        const notes: RecordingNotes = await response.json();
        if (!controller.signal.aborted) setResult({ key: trackKey, notes });
      } catch {
        if (controller.signal.aborted) return;
        if (!retry) setResult({ key: trackKey, notes: {}, failed: true });
        else timer = setTimeout(() => void load(trackKey, false), 15_000);
      }
    }
    void load(key, true);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, key, expanded, cached]);

  return result?.key === key ? result?.notes : undefined;
}

export function recordingCredit(notes?: RecordingNotes) {
  return notes?.note ?? (notes?.musician && notes.instrument
    ? `${notes.musician} plays ${notes.instrument} on this recording.` : undefined);
}
