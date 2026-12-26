import { useEffect, useRef, useState } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import type { RecordingNotes, SleeveArt, SonosState } from './types';

export function useSleeve(track?: Extract<SonosState, { status: 'ready' }>, notes?: RecordingNotes, showSleeves = true) {
  const active = useWallPageActive();
  const details = useRef<{ show: () => void }>(null);
  const album = track?.playbackContext?.album;
  const key = album ? JSON.stringify([track?.artist, album]) : undefined;
  const scans = useSleeveArt(key, showSleeves ? track : undefined);
  return {
    ...scans, key, album, notes, fallback: track?.artwork, showSleeves, details,
    show: () => details.current?.show(),
    prepare: active && !!track,
  };
}

export function useSleeveArt(key?: string, track?: Extract<SonosState, { status: 'ready' }>) {
  const active = useWallPageActive();
  const [result, setResult] = useState<{ key: string; art: SleeveArt }>();
  const [failed, setFailed] = useState<string>();
  const art = track?.sleeveAvailable && result?.key === key ? result?.art : undefined;
  const lookup = active && track?.sleeveAvailable && !art ? track.trackKey : undefined;
  useEffect(() => {
    if (!key || !lookup) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load(albumKey: string, id: string, retry: boolean) {
      try {
        const response = await fetch('/api/sonos?' + new URLSearchParams({ sleeve: id }), {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]),
        });
        if (!response.ok) throw new Error('Sleeve unavailable');
        const scans: SleeveArt = await response.json();
        if (!controller.signal.aborted) setResult({ key: albumKey, art: scans });
      } catch {
        if (controller.signal.aborted) return;
        if (!retry) setFailed(albumKey);
        else timer = setTimeout(() => void load(albumKey, id, false), 30_000);
      }
    }
    void load(key, lookup, true);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [lookup, key]);
  return { art, searching: !!key && !!lookup && failed !== key };
}
