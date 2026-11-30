import { useEffect, useState } from 'react';
import { sonosCardVisibility } from './visibility';
import type { SonosCommand, SonosState } from './types';

export function useSonos(active: boolean) {
  const [snapshot, setSnapshot] = useState<{ state: SonosState } & ReturnType<typeof sonosCardVisibility>>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!active || pending) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    function observe(state: SonosState) {
      if (controller.signal.aborted) return;
      const now = performance.now();
      setSnapshot((previous) => ({ state, ...sonosCardVisibility(state, now, previous?.idleSince) }));
    }
    async function poll() {
      try {
        const response = await fetch('/api/sonos', { signal: controller.signal });
        const next = response.ok ? await response.json() as SonosState : { status: 'unavailable' } as const;
        observe(next);
      } catch {
        observe({ status: 'unavailable' });
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 4_000);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, pending, refresh]);

  async function send(command: SonosCommand) {
    setPending(true);
    setError('');
    try {
      const query = new URLSearchParams(typeof command === 'string'
        ? { action: command } : { volume: String(command.volume) });
      const response = await fetch(`/api/sonos?${query}`, { method: 'POST' });
      if (!response.ok) throw new Error('Command failed.');
    } catch {
      setError('Sonos could not complete that command. Try again.');
    } finally {
      setPending(false);
      setRefresh((value) => value + 1);
    }
  }

  return { state: snapshot?.state, hideCard: snapshot?.hideCard ?? false, pending, error, send };
}
