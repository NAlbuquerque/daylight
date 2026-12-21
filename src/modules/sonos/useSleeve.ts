import { useEffect, useState } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import type { SleeveArt, SonosState } from './types';

export function useSleeve(track?: Extract<SonosState, { status: 'ready' }>) {
  const active = useWallPageActive();
  const album = track?.playbackContext?.album;
  const key = album ? JSON.stringify([track?.artist, album]) : undefined;
  const [result, setResult] = useState<{ key: string; art: SleeveArt }>();
  const art = result?.key === key ? result?.art : undefined;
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
        if (retry && !controller.signal.aborted) timer = setTimeout(() => void load(albumKey, id, false), 30_000);
      }
    }
    void load(key, lookup, true);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [lookup, key]);
  return { key, album, art, fallback: track?.artwork };
}
