import { getMoonIllumination } from 'suncalc';
import type { WeatherData } from './forecast';

const day = 86_400_000;

export function skyAt(date: Date, timeZone: string, data: WeatherData) {
  const now = date.getTime();
  const forecasts = data.status === 'ready' ? [data.station, ...data.outlook ?? []] : [];
  let sunset: number | undefined;
  let sunrise: number | undefined;
  for (const forecast of forecasts) {
    const rise = forecast?.sunrise;
    const set = forecast?.sunset;
    if (rise === undefined || set === undefined || !(rise < set)) continue;
    if (rise <= now && now < set) return { progress: (now - rise) / (set - rise) };
    // Use the adjacent day's actual boundary when available, otherwise
    // approximate it from the nearest complete forecast.
    if (now < rise) {
      sunrise = rise;
      sunset ??= set - day;
      break;
    }
    sunset = set;
    sunrise = rise + day;
  }

  let progress: number;
  if (sunset !== undefined && sunrise !== undefined && sunset <= now && now < sunrise && sunrise - sunset < day) {
    progress = (now - sunset) / (sunrise - sunset);
  } else {
    // Sample and offline clocks use a 6 am to 6 pm day.
    const local = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', hour: 'numeric', minute: 'numeric',
    }).formatToParts(date);
    const part = (type: string) => Number(local.find(entry => entry.type === type)?.value);
    const hour = part('hour') + part('minute') / 60;
    if (hour >= 6 && hour < 18) return { progress: (hour - 6) / 12 };
    progress = ((hour + 6) % 24) / 12;
  }
  return { progress, moon: getMoonIllumination(date) };
}
