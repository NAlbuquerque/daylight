import { useEffect, useRef, useState } from 'react';
import { initialRetryMs, useInitialRetry } from '../../lib/useInitialRetry';
import type { WeatherData } from './forecast';

const offline = { status: 'offline' } as const;

export function useWeather(active = true) {
  const [weather, setWeather] = useState<WeatherData>({ status: 'loading' });
  const received = useRef(0);
  const shouldRetry = useInitialRetry();
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      let data: WeatherData | undefined;
      try {
        const response = await fetch('/api/weather', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (response.ok) data = await response.json() as WeatherData;
      } catch { /* Keep the dashboard available without weather. */ }
      if (controller.signal.aborted) return;
      if (shouldRetry(!data || data.status === 'offline')) {
        timer = setTimeout(refresh, initialRetryMs);
        return;
      }
      const now = Date.now();
      if (data?.status === 'ready' && !data.forecastStale) received.current = now;
      const recent = now - received.current < 60 * 60_000;
      setWeather(previous => data ?? (recent && previous.status === 'ready'
        ? { ...previous, forecastStale: true, alerts: undefined, alertsUnavailable: true } : offline));
      timer = setTimeout(refresh, data?.status === 'ready' ? 2 * 60_000 : 60_000);
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, shouldRetry]);
  return weather;
}
