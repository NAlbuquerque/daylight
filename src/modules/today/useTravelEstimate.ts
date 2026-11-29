import { useEffect, useState } from 'react';
import { travelRefreshMs, type TravelEstimate } from './travel';

export function useTravelEstimate(eventId?: string) {
  const [estimate, setEstimate] = useState<TravelEstimate | null>(null);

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
        if (!controller.signal.aborted) setEstimate(result);
      } catch {
        if (!controller.signal.aborted) setEstimate(null);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, delay);
      }
    }

    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [eventId]);

  return estimate?.eventId === eventId ? estimate : null;
}
