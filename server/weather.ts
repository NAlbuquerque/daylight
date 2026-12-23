import { providerWarning, type ModuleActivity } from './activity.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DailyForecast, ForecastDay, HourlyWeather, PrecipitationStep, WeatherAlert, WeatherData, WeatherStation } from '../src/modules/weather/forecast.ts';
import { readWeatherAlerts, weatherRecord as record } from './weather-alerts.ts';
import { openWeatherRadar } from './weather-radar.ts';

const refreshMs = 15 * 60_000;
const offline = { status: 'offline' } as const;

function condition(code: unknown): DailyForecast['condition'] | undefined {
  if (code === 0) return 'sunny';
  if ([1, 2, 3, 45, 48].some((value) => code === value)) return 'cloudy';
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].some((value) => code === value)) return 'rain';
  if ([71, 73, 75, 77, 85, 86].some((value) => code === value)) return 'snow';
  if (code === 95 || code === 96 || code === 99) return 'storm';
}

function number(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function epoch(value: unknown) {
  const seconds = number(value);
  return seconds === undefined ? undefined : seconds * 1000;
}

function at(value: unknown, index: number) {
  return Array.isArray(value) ? value[index] as unknown : undefined;
}

function readHours(hourly: Record<string, unknown>) {
  const hours: HourlyWeather[] = [];
  const times = Array.isArray(hourly.time) ? hourly.time : [];
  for (const [index, value] of times.entries()) {
    const time = epoch(value);
    if (time === undefined || !Number.isFinite(new Date(time).getTime())) continue;
    const daylight = number(at(hourly.is_day, index));
    hours.push({
      time, temperature: number(at(hourly.temperature_2m, index)),
      precipitation: number(at(hourly.precipitation_probability, index)),
      wind: number(at(hourly.wind_speed_10m, index)),
      snowfall: number(at(hourly.snowfall, index)),
      gusts: number(at(hourly.wind_gusts_10m, index)),
      feelsLike: number(at(hourly.apparent_temperature, index)),
      humidity: number(at(hourly.relative_humidity_2m, index)),
      uvIndex: number(at(hourly.uv_index, index)),
      condition: condition(at(hourly.weather_code, index)),
      night: daylight === undefined ? undefined : daylight === 0,
    });
  }
  return hours;
}

function readStation(current: Record<string, unknown>, daily: Record<string, unknown>, hours: HourlyWeather[]): WeatherStation | undefined {
  const now = epoch(current.time);
  if (now === undefined) return undefined;
  const next12 = hours.filter(({ time }) => time >= Math.floor(now / 3_600_000) * 3_600_000 && time <= now + 12 * 3_600_000);
  return {
    feelsLike: number(current.apparent_temperature), humidity: number(current.relative_humidity_2m),
    dewPoint: number(current.dew_point_2m), pressure: number(current.pressure_msl), visibility: number(current.visibility),
    wind: number(current.wind_speed_10m), direction: number(current.wind_direction_10m), gusts: number(current.wind_gusts_10m),
    uvIndex: number(at(daily.uv_index_max, 0)), snowfall: number(at(daily.snowfall_sum, 0)),
    sunrise: epoch(at(daily.sunrise, 0)), sunset: epoch(at(daily.sunset, 0)), hourly: next12,
  };
}

export function readForecast(value: unknown): WeatherData {
  const { current, daily, hourly, timezone, minutely_15: minutely, utc_offset_seconds: offset } = record(value);
  const { temperature_2m: temperature, weather_code: currentCode } = record(current);
  const { time: dailyTimes, weather_code: codes, temperature_2m_max: highs, temperature_2m_min: lows } = record(daily);
  const currentCondition = condition(currentCode);
  if (!currentCondition || typeof temperature !== 'number' || !Number.isFinite(temperature)
    || !Array.isArray(codes) || !Array.isArray(highs) || !Array.isArray(lows)) return offline;
  const week: DailyForecast[] = [];
  const outlook: ForecastDay[] = [];
  const hours = readHours(record(hourly));
  const fields = record(daily);
  const forecastZone = typeof timezone === 'string' ? timezone : undefined;
  // Group by the location's actual civil day, including 23- and 25-hour days.
  const localDate = forecastZone && new Intl.DateTimeFormat('sv-SE', { timeZone: forecastZone });
  const byDate = new Map<string, HourlyWeather[]>();
  for (const hour of hours) {
    const key = localDate ? localDate.format(hour.time) : new Date(hour.time + (number(offset) ?? 0) * 1000).toISOString().slice(0, 10);
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key)!.push(hour);
  }
  for (let index = 0; index < 10; index++) {
    const dailyCondition = condition(codes[index]);
    const high: unknown = highs[index];
    const low: unknown = lows[index];
    if (!dailyCondition || typeof high !== 'number' || typeof low !== 'number'
      || !Number.isFinite(high) || !Number.isFinite(low)) {
      if (index < 7) return offline;
      break;
    }
    // Open-Meteo uses the response's UTC offset for daily boundaries.
    const dayStart = epoch(at(dailyTimes, index));
    const localDay = dayStart === undefined ? undefined : new Date(dayStart + (number(offset) ?? 0) * 1000);
    const date = localDay && Number.isFinite(localDay.getTime()) ? localDay.toISOString().slice(0, 10) : undefined;
    if (index < 7) week.push({ condition: dailyCondition, high, low, ...(date && { date }) });
    if (date) outlook.push({
      date, condition: dailyCondition, high, low, hours: byDate.get(date) ?? [],
      sunrise: epoch(at(fields.sunrise, index)), sunset: epoch(at(fields.sunset, index)),
      uvIndex: number(at(fields.uv_index_max, index)), amount: number(at(fields.precipitation_sum, index)),
      probability: number(at(fields.precipitation_probability_max, index)),
    });
  }
  const station = readStation(record(current), fields, hours);
  const now = epoch(record(current).time);
  const { time: times, weather_code: nearTermCodes } = record(minutely);
  const precipitationOutlook: PrecipitationStep[] = [];
  if (now !== undefined && Array.isArray(times)) {
    for (const [index, timestamp] of times.entries()) {
      const time = epoch(timestamp);
      const predicted = condition(at(nearTermCodes, index));
      if (time !== undefined && time > now && predicted) precipitationOutlook.push({ time, condition: predicted });
    }
  }
  if (station && precipitationOutlook.length) station.precipitationOutlook = precipitationOutlook;
  // Keep the dashboard's Rain soon indicator limited to the next quarter hour.
  const rainExpectedBy = now !== undefined && (currentCondition === 'cloudy' || currentCondition === 'sunny')
    ? precipitationOutlook.find(step => step.time <= now + refreshMs && (step.condition === 'rain' || step.condition === 'storm'))?.time
    : undefined;
  return { status: 'ready', current: temperature, condition: currentCondition,
    high: week[0].high, low: week[0].low, tomorrow: week[1], week, outlook, forecastZone, ...(station && { station }), ...(rainExpectedBy !== undefined && { rainExpectedBy }) };
}

export function readWeatherLocation(env: Record<string, string | undefined>) {
  const latitude = env.HOMECALENDAR_WEATHER_LATITUDE?.trim();
  const longitude = env.HOMECALENDAR_WEATHER_LONGITUDE?.trim();
  if (!latitude || !longitude || !(Math.abs(Number(latitude)) <= 90 && Math.abs(Number(longitude)) <= 180)) return null;
  return { latitude: Number(latitude), longitude: Number(longitude), label: env.HOMECALENDAR_WEATHER_LOCATION?.trim() || '' };
}

export function openWeatherRoute(env: Record<string, string | undefined>, requestProvider: typeof fetch = fetch, activity?: ModuleActivity) {
  const location = readWeatherLocation(env);
  const warn = providerWarning(activity, 'weather');
  const radar = openWeatherRadar(location, requestProvider, warn);
  let forecast: { data: WeatherData; expires: number } | undefined;
  let alerts: { data?: WeatherAlert[]; expires: number } | undefined;
  let lastForecast: { data: WeatherData; time: number } | undefined;
  let pendingForecast: Promise<WeatherData> | undefined;
  let pendingAlerts: Promise<WeatherAlert[] | undefined> | undefined;

  async function refreshForecast(): Promise<WeatherData> {
    if (!location) return offline;
    const params = new URLSearchParams({
      latitude: String(location.latitude), longitude: String(location.longitude), timezone: 'auto', timeformat: 'unixtime', forecast_days: '10',
      current: 'temperature_2m,weather_code,apparent_temperature,relative_humidity_2m,dew_point_2m,pressure_msl,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m',
      hourly: 'temperature_2m,precipitation_probability,wind_speed_10m,snowfall,weather_code,is_day,relative_humidity_2m,apparent_temperature,wind_gusts_10m,uv_index',
      minutely_15: 'weather_code', forecast_minutely_15: '50',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,snowfall_sum,precipitation_sum,precipitation_probability_max',
    });
    let data: WeatherData = offline;
    try {
      const response = await requestProvider(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: AbortSignal.timeout(5000) });
      if (response.ok) data = readForecast(await response.json());
    } catch { /* A brief provider failure can use the previous forecast. */ }
    if (data.status === 'ready') lastForecast = { data, time: Date.now() };
    else if (forecast?.data.status !== 'offline' && !(forecast?.data.status === 'ready' && forecast.data.forecastStale)) {
      warn('Open-Meteo forecast unavailable.');
    }
    const cached = data.status === 'offline' && lastForecast && Date.now() - lastForecast.time < 60 * 60_000
      ? { ...lastForecast.data, forecastStale: true } : data;
    forecast = { data: cached, expires: Date.now() + (data.status === 'ready' ? refreshMs : cached.status === 'ready' ? 60_000 : 1_000) };
    return cached;
  }

  async function refreshAlerts() {
    if (!location) return undefined;
    let data: WeatherAlert[] | undefined;
    const point = `${location.latitude.toFixed(4)},${location.longitude.toFixed(4)}`;
    try {
      const response = await requestProvider(`https://api.weather.gov/alerts/active?point=${point}`, {
        headers: { 'User-Agent': 'Daylight (https://github.com/NAlbuquerque/daylight)', Accept: 'application/geo+json' },
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) data = readWeatherAlerts(await response.json());
    } catch { /* Forecasts remain available independently of NWS alerts. */ }
    alerts = { data, expires: Date.now() + (data ? 2 * 60_000 : 60_000) };
    return data;
  }

  return async (request: IncomingMessage, response: ServerResponse) => {
    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' }).end();
      return;
    }
    const query = new URL(request.url ?? '/', 'http://localhost').searchParams;
    if (query.has('radar')) return radar(query, response);
    const [conditions, advisories] = await Promise.all([
      forecast && forecast.expires > Date.now() ? forecast.data
        : (pendingForecast ??= refreshForecast().finally(() => { pendingForecast = undefined; })),
      alerts && alerts.expires > Date.now() ? alerts.data
        : (pendingAlerts ??= refreshAlerts().finally(() => { pendingAlerts = undefined; })),
    ]);
    const data: WeatherData = {
      ...conditions,
      ...(location?.label && { location: location.label }),
      ...(advisories && { alerts: advisories.filter(({ endsAt }) => endsAt === undefined || endsAt > Date.now()) }),
      ...(location && !advisories && { alertsUnavailable: true }),
    };
    response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
  };
}
