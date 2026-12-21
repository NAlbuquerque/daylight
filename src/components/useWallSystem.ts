import { useEffect, useState } from 'react';
import type { ShutdownStatus } from './ShutdownControl';

export function useWallSystem(active: boolean) {
  const [system, setSystem] = useState<(ShutdownStatus & { version?: string }) | null>();
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void fetch('/api/system', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) })
      .then(async response => response.ok ? await response.json() : null)
      .then(status => { if (!controller.signal.aborted) setSystem(status); })
      .catch(() => { if (!controller.signal.aborted) setSystem(null); });
    return () => controller.abort();
  }, [active]);
  return system;
}
