import { Skeleton } from '../../ui/Skeleton';
import { Temporal } from 'temporal-polyfill';
import { WeatherOutlook } from './WeatherOutlook';
import { ArrowUp, CloudSnow, Droplets, Eye, Gauge, MapPin, Moon, Sun, Sunrise, Sunset } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatClock, formatTemperature, formatTime, formatWind } from '../../lib/format';
import { useClockTime } from '../../lib/useClockTime';
import { useWallPageActive } from '../../lib/wallPageActivity';
import { Panel } from '../../ui/Panel';
import { HourlyWeatherChart } from './HourlyWeatherChart';
import { WeatherAlerts } from './WeatherAlerts';
import { WeatherRadar } from './WeatherRadar';
import { sampleWeather, weatherConditions, type WeatherData, type WeatherStation } from './forecast';
import './weather-station.css';

const compass = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const flakes = [4, 12, 19, 28, 36, 43, 51, 60, 66, 73, 81, 88, 94, 98];
const snowLayer = <div className="weather-snow" aria-hidden="true">
  {flakes.map((left, index) => <i key={left} style={{
    '--flake-x': `${left}%`, '--flake-y': `${(index * 37) % 100}%`, '--flake-duration': `${10 + (index * 7) % 12}s`,
    '--flake-delay': `${-index}s`, '--flake-size': `${3 + index % 4}px`,
  } as CSSProperties} />)}
</div>;

function StationReadings({ station, preferences, now }: { station: WeatherStation; preferences: RegionalPreferences; now: number }) {
  const us = preferences.temperatureUnit === 'F';
  const decimal = new Intl.NumberFormat(preferences.locale, { maximumFractionDigits: us ? 2 : 0 });
  const uv = station.uvIndex === undefined ? undefined : Math.round(station.uvIndex);
  const readings = [
    { label: 'Humidity', level: station.humidity, Icon: Droplets, value: station.humidity === undefined ? undefined : `${Math.round(station.humidity)}%`,
      detail: station.dewPoint === undefined ? undefined : `Dew point ${formatTemperature(station.dewPoint, preferences)}` },
    { label: 'Pressure', level: station.pressure === undefined ? undefined : (station.pressure - 960) / 0.8, Icon: Gauge, value: station.pressure === undefined ? undefined
      : decimal.format(us ? station.pressure / 33.8639 : station.pressure), unit: us ? 'inHg' : 'hPa', detail: 'Sea-level pressure' },
    { label: 'Peak UV', Icon: Sun, level: uv === undefined ? undefined : uv / 12 * 100, value: uv,
      detail: uv === undefined ? undefined : uv < 3 ? 'Low' : uv < 6 ? 'Moderate' : uv < 8 ? 'High' : uv < 11 ? 'Very high' : 'Extreme' },
    { label: 'Visibility', Icon: Eye, value: station.visibility === undefined ? undefined
      : decimal.format(station.visibility / (us ? 1609.344 : 1000)), unit: us ? 'mi' : 'km', detail: 'Current visibility' },
  ].filter(({ value }) => value !== undefined);
  const { sunrise, sunset } = station;
  const daylight = sunrise !== undefined && sunset !== undefined && sunset > sunrise;
  if (!readings.length && !daylight) return null;
  const ratio = daylight ? Math.max(0, Math.min(1, (now - sunrise) / (sunset - sunrise))) : 0;
  const duration = daylight ? Math.round((sunset - sunrise) / 60_000) : 0;
  return <Panel as="section" className="weather-station-panel weather-instruments" aria-label="Station readings">
    {readings.length > 0 && <dl>{readings.map(({ label, Icon, value, unit, detail, level }) => <div key={label}>
      <dt><Icon aria-hidden="true" /> {label}</dt>
      <dd>
        {value}{unit && <span className="weather-reading-unit"> {unit}</span>}
        {level !== undefined && <span className="weather-meter" data-reading={label} aria-hidden="true">
          <i style={{ left: Math.max(0, Math.min(100, level)) + '%' }} />
        </span>}
        {detail && <small>{detail}</small>}
      </dd>
    </div>)}</dl>}
    {daylight && <div className="weather-daylight">
      <div><Sunrise aria-hidden="true" /><span>Sunrise<strong>{formatTime(new Date(sunrise), preferences)}</strong></span></div>
      <div className="weather-daylight-arc">
        <svg viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true">
          <path d="M2 34 Q50 -26 98 34" fill="none" vectorEffect="non-scaling-stroke" />
          {now >= sunrise && now <= sunset && <circle cx={2 + 96 * ratio} cy={34 - 120 * ratio * (1 - ratio)} r="1.8" />}
        </svg>
        <span>{Math.floor(duration / 60)} hr {duration % 60} min of daylight</span>
      </div>
      <div><Sunset aria-hidden="true" /><span>Sunset<strong>{formatTime(new Date(sunset), preferences)}</strong></span></div>
    </div>}
  </Panel>;
}

export function WeatherStationApp({ preferences: regional, data = sampleWeather, active = true }: {
  preferences: RegionalPreferences;
  data?: WeatherData;
  active?: boolean;
}) {
  const now = useClockTime();
  const pageActive = useWallPageActive();
  const ready = data.status === 'ready' ? data : undefined;
  const preferences = ready?.forecastZone ? { ...regional, timeZone: ready.forecastZone } : regional;
  const today = Temporal.Instant.fromEpochMilliseconds(now.getTime()).toZonedDateTimeISO(preferences.timeZone).toPlainDate();
  const station = ready?.station;
  const hours = station?.hourly.filter(({ time }) => time + 3_600_000 > now.getTime()).slice(0, 12) ?? [];
  const snow = ready?.condition === 'snow' || hours.some(({ snowfall }) => (snowfall ?? 0) >= 0.1)
    || (!hours.length && (station?.snowfall ?? 0) >= 0.1);
  const days = ready?.outlook?.length ? ready.outlook : ready?.week?.map((day, index) => ({
    ...day, date: day.date ?? today.add({ days: index }).toString(), hours: [],
  })) ?? [];
  const night = hours[0]?.night && ready?.condition === 'sunny';
  const condition = night ? { Icon: Moon, label: 'Clear' } : ready && weatherConditions[ready.condition];
  const Icon = condition?.Icon ?? Sun;
  const windDirection = station?.direction === undefined ? undefined : compass[Math.round(station.direction / 22.5) % 16];
  const snowfall = hours.reduce((sum, hour) => sum + (hour.snowfall ?? 0), 0);
  const imperial = preferences.temperatureUnit === 'F';
  const displayedSnowfall = imperial ? snowfall / 2.54 : snowfall;
  return <section className="weather-station" aria-labelledby="weather-app-title">
    <header className="weather-station-title">
      <div><h1 id="weather-app-title">Weather</h1>
        {data.location && <p><MapPin size={19} aria-hidden="true" /> {data.location}</p>}
      </div>
      {data === sampleWeather && <small>Sample forecast</small>}
      {data.forecastStale && <small>Showing last available forecast</small>}
    </header>
    <WeatherAlerts alerts={data.alerts} preferences={preferences} />
    {data.alertsUnavailable && <p className="weather-station-status" role="status">NWS weather alerts unavailable for this location.</p>}
    {ready ? <Panel as="section" className="weather-station-current" data-sky={night ? 'night' : ready.condition} aria-label="Current conditions">
      <div>
        <p data-wall-clock-redundant="">{formatClock(now, preferences).date}</p>
        <div className="weather-station-temperature">
          {formatTemperature(ready.current, preferences)}
          <span> {imperial ? 'Fahrenheit' : 'Celsius'}</span>
        </div>
        <div className="weather-station-condition"><Icon aria-hidden="true" /> {condition?.label}</div>
        <dl>
          {station?.feelsLike !== undefined && <div><dt>Feels like</dt><dd>{formatTemperature(station.feelsLike, preferences)}</dd></div>}
          <div><dt>High</dt><dd>{formatTemperature(ready.high, preferences)}</dd></div>
          {ready.low !== undefined && <div><dt>Low</dt><dd>{formatTemperature(ready.low, preferences)}</dd></div>}
        </dl>
        {snowfall >= 0.1 && <p className="weather-station-snow-total"><CloudSnow size={20} aria-hidden="true" />
          {new Intl.NumberFormat(preferences.locale, { maximumFractionDigits: displayedSnowfall < 0.1 ? 2 : 1 }).format(displayedSnowfall)} {imperial ? 'in.' : 'cm'} of snow in the next 12 hours
        </p>}
      </div>
      {station?.wind !== undefined && <div className="weather-wind">
        {windDirection && <div className="weather-compass" aria-hidden="true">
          <span>N</span><span>E</span><span>S</span><span>W</span>
          <ArrowUp style={{ rotate: `${station.direction}deg` }} />
        </div>}
        <strong>{windDirection && `${windDirection} `}{formatWind(station.wind, preferences)}</strong>
        {station.gusts !== undefined && <p>Gusts to {formatWind(station.gusts, preferences)}</p>}
      </div>}
    </Panel> : <Panel className="weather-station-panel">{data.status === 'loading' ? <Skeleton label="Loading forecast" /> : <p>Forecast unavailable.</p>}</Panel>}
    {hours.length > 0 && <HourlyWeatherChart hours={hours} preferences={preferences} />}
    <div className="weather-planner">
      {active && ready && days.length > 0 && <WeatherOutlook days={days} current={ready.current} today={today.toString()} preferences={preferences} />}
      <div className="weather-local">
        {active && pageActive && <WeatherRadar location={data.location}
          outlook={data.forecastStale ? undefined : station?.precipitationOutlook}
          current={data.forecastStale ? undefined : ready?.condition} preferences={preferences}
          temperature={ready && !data.forecastStale ? formatTemperature(ready.current, preferences) : undefined} now={now.getTime()} />}
        {station && <StationReadings station={station} preferences={preferences} now={now.getTime()} />}
      </div>
    </div>
    {active && snow && snowLayer}
  </section>;
}
