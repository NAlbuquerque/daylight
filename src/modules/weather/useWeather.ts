import { useEffect, useState } from 'react';
import type { WeatherData } from './forecast';

const offline = { status: 'offline' } as const;

export function useWeather(active = true) {
  const [weather, setWeather] = useState<WeatherData>({ status: 'loading' });
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      let data: WeatherData = offline;
      try {
        const response = await fetch('/api/weather', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (response.ok) data = await response.json() as WeatherData;
      } catch { /* Keep the dashboard available without weather. */ }
      if (controller.signal.aborted) return;
      setWeather(data);
      timer = setTimeout(refresh, data.status === 'ready' ? 2 * 60_000 : 60_000);
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active]);
  return weather;
}
