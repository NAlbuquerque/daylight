import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DailyForecast, WeatherData } from '../src/modules/weather/forecast.ts';

const refreshMs = 15 * 60_000;
const offline = { status: 'offline' } as const;

function condition(code: unknown): DailyForecast['condition'] | undefined {
  if (code === 0) return 'sunny';
  if ([1, 2, 3, 45, 48].some((value) => code === value)) return 'cloudy';
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].some((value) => code === value)) return 'rain';
  if ([71, 73, 75, 77, 85, 86].some((value) => code === value)) return 'snow';
  if (code === 95 || code === 96 || code === 99) return 'storm';
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}

export function readForecast(value: unknown): WeatherData {
  const { current, daily } = record(value);
  const { temperature_2m: temperature, weather_code: currentCode } = record(current);
  const { weather_code: codes, temperature_2m_max: highs, temperature_2m_min: lows } = record(daily);
  const currentCondition = condition(currentCode);
  if (!currentCondition || typeof temperature !== 'number' || !Number.isFinite(temperature)
    || !Array.isArray(codes) || !Array.isArray(highs) || !Array.isArray(lows)) return offline;
  const week: DailyForecast[] = [];
  for (let index = 0; index < 7; index++) {
    const dailyCondition = condition(codes[index]);
    const high: unknown = highs[index];
    const low: unknown = lows[index];
    if (!dailyCondition || typeof high !== 'number' || typeof low !== 'number'
      || !Number.isFinite(high) || !Number.isFinite(low)) return offline;
    week.push({ condition: dailyCondition, high, low });
  }
  return { status: 'ready', current: temperature, condition: currentCondition,
    high: week[0].high, low: week[0].low, tomorrow: week[1], week };
}

export function readWeatherLocation(env: Record<string, string | undefined>) {
  const latitude = env.HOMECALENDAR_WEATHER_LATITUDE?.trim();
  const longitude = env.HOMECALENDAR_WEATHER_LONGITUDE?.trim();
  if (!latitude || !longitude || !(Math.abs(Number(latitude)) <= 90 && Math.abs(Number(longitude)) <= 180)) return null;
  return { latitude: Number(latitude), longitude: Number(longitude), label: env.HOMECALENDAR_WEATHER_LOCATION?.trim() || '' };
}

export function openWeatherRoute(env: Record<string, string | undefined>) {
  const location = readWeatherLocation(env);
  let cache: { data: WeatherData; expires: number } | undefined;
  let pending: Promise<WeatherData> | undefined;

  async function refresh(): Promise<WeatherData> {
    let data: WeatherData = offline;
    if (location) {
      const params = new URLSearchParams({
        latitude: String(location.latitude), longitude: String(location.longitude), timezone: 'auto', forecast_days: '7',
        current: 'temperature_2m,weather_code',
        daily: 'weather_code,temperature_2m_max,temperature_2m_min',
      });
      try {
        const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: AbortSignal.timeout(5000) });
        if (response.ok) data = readForecast(await response.json());
      } catch { /* The wall can still display the clock and other modules. */ }
    }
    cache = { data, expires: Date.now() + (data.status === 'ready' ? refreshMs : 60_000) };
    return data;
  }

  return async (request: IncomingMessage, response: ServerResponse) => {
    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' }).end();
      return;
    }
    const data = cache && cache.expires > Date.now()
      ? cache.data
      : await (pending ??= refresh().finally(() => { pending = undefined; }));
    response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
  };
}
