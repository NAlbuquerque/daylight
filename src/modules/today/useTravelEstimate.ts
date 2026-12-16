import { useEffect, useRef, useState } from 'react';
import { travelRefreshMs, type TravelEstimate } from './travel';

export function useTravelEstimate(eventId?: string) {
  const [estimate, setEstimate] = useState<TravelEstimate | null>(null);

  const nextRefresh = useRef<{ eventId: string; at: number } | undefined>(undefined);

  useEffect(() => {
    if (!eventId) return;
    const query = new URLSearchParams({ event: eventId });
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function refresh() {
      let delay = travelRefreshMs;
      try {
        const response = await fetch(`/api/calendar-travel?${query}`, {
          headers: { 'X-Daylight-Calendar': '1' },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
        });
        if (response.status === 429) delay = 60_000;
        const result = response.status === 200 ? await response.json() as TravelEstimate : null;
        if (controller.signal.aborted) return;
        nextRefresh.current = result ? { eventId: result.eventId, at: Date.now() + delay } : undefined;
        setEstimate(result);
      } catch {
        if (controller.signal.aborted) return;
        nextRefresh.current = undefined;
        setEstimate(null);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, delay);
      }
    }

    // A quick return from another app can hit the server's one-minute rate limit.
    const next = nextRefresh.current;
    const remaining = next?.eventId === eventId ? next.at - Date.now() : 0;
    if (remaining > 0) timer = setTimeout(refresh, remaining);
    else void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [eventId]);

  return estimate?.eventId === eventId ? estimate : null;
}
