import { Skeleton } from '../../ui/Skeleton';
import { ArrowUp, CloudSnow, Droplets, Eye, Gauge, MapPin, Sun, Sunrise, Sunset } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatClock, formatTemperature, formatTime } from '../../lib/format';
import { useClockTime } from '../../lib/useClockTime';
import { Panel } from '../../ui/Panel';
import { HourlyWeatherChart, formatWind } from './HourlyWeatherChart';
import { WeatherAlerts } from './WeatherAlerts';
import { WeatherRadar } from './WeatherRadar';
import { sampleWeather, weatherConditions, type DailyForecast, type WeatherData, type WeatherStation } from './forecast';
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
  const readings = [
    { label: 'Humidity', Icon: Droplets, value: station.humidity === undefined ? undefined : `${Math.round(station.humidity)}%`,
      detail: station.dewPoint === undefined ? undefined : `Dew point ${formatTemperature(station.dewPoint, preferences)}` },
    { label: 'Pressure', Icon: Gauge, value: station.pressure === undefined ? undefined
      : decimal.format(us ? station.pressure / 33.8639 : station.pressure), unit: us ? 'inHg' : 'hPa', detail: 'Sea-level pressure' },
    { label: 'UV index', Icon: Sun, value: station.uvIndex === undefined ? undefined : String(Math.round(station.uvIndex)), detail: 'Today’s peak' },
    { label: 'Visibility', Icon: Eye, value: station.visibility === undefined ? undefined
      : decimal.format(station.visibility / (us ? 1609.344 : 1000)), unit: us ? 'mi' : 'km', detail: 'Current visibility' },
  ].filter(({ value }) => value !== undefined);
  const { sunrise, sunset } = station;
  const daylight = sunrise !== undefined && sunset !== undefined && sunset > sunrise;
  if (!readings.length && !daylight) return null;
  const ratio = daylight ? Math.max(0, Math.min(1, (now - sunrise) / (sunset - sunrise))) : 0;
  const duration = daylight ? Math.round((sunset - sunrise) / 60_000) : 0;
  return <Panel as="section" className="weather-station-panel weather-instruments" aria-labelledby="weather-instruments-heading">
    <h2 id="weather-instruments-heading">Station readings</h2>
    {readings.length > 0 && <dl>{readings.map(({ label, Icon, value, unit, detail }) => <div key={label}>
      <dt><Icon aria-hidden="true" /> {label}</dt><dd>{value}{unit && <span className="weather-reading-unit"> {unit}</span>}{detail && <small>{detail}</small>}</dd>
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

function WeekOutlook({ days, now, preferences }: { days: readonly DailyForecast[]; now: Date; preferences: RegionalPreferences }) {
  const parts = new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: 'numeric', day: 'numeric', timeZone: preferences.timeZone,
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const weekday = new Intl.DateTimeFormat(preferences.locale, { weekday: 'short', timeZone: 'UTC' });
  const bottom = Math.min(...days.map(({ high, low }) => low ?? high));
  const top = Math.max(...days.map(({ high }) => high));
  return <Panel as="section" className="weather-station-panel weather-outlook" aria-labelledby="weather-outlook-heading">
    <h2 id="weather-outlook-heading">{days.length}-day outlook</h2>
    <ul>{days.map(({ high, low, condition }, index) => {
      const { Icon, label } = weatherConditions[condition];
      const ForecastIcon = Icon ?? Sun;
      const day = index ? weekday.format(Date.UTC(get('year'), get('month') - 1, get('day') + index)) : 'Today';
      const range = Math.max(top - bottom, 1);
      return <li key={index} aria-label={`${day}, ${label}, high ${formatTemperature(high, preferences)}${low === undefined ? '' : `, low ${formatTemperature(low, preferences)}`}`}>
        <strong>{day}</strong><ForecastIcon aria-hidden="true" />
        <span>{low === undefined ? '—' : formatTemperature(low, preferences)}</span>
        <div className="weather-outlook-range" aria-hidden="true" style={{
          '--range-start': `${((low ?? high) - bottom) / range * 100}%`,
          '--range-size': `${(high - (low ?? high)) / range * 100}%`,
        } as CSSProperties} />
        <b>{formatTemperature(high, preferences)}</b>
      </li>;
    })}</ul>
  </Panel>;
}

export function WeatherStationApp({ preferences, data = sampleWeather, active = true }: {
  preferences: RegionalPreferences;
  data?: WeatherData;
  active?: boolean;
}) {
  const now = useClockTime();
  const ready = data.status === 'ready' ? data : undefined;
  const station = ready?.station;
  const hours = station?.hourly.filter(({ time }) => time + 3_600_000 > now.getTime()) ?? [];
  const snow = ready?.condition === 'snow' || hours.some(({ snowfall }) => (snowfall ?? 0) >= 0.1)
    || (!hours.length && (station?.snowfall ?? 0) >= 0.1);
  const days = ready?.week ?? (ready?.tomorrow ? [ready, ready.tomorrow] : []);
  const condition = ready && weatherConditions[ready.condition];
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
    {ready ? <Panel as="section" className="weather-station-current" aria-label="Current conditions">
      <div>
        <p>{formatClock(now, preferences).date}</p>
        <div className="weather-station-temperature">{formatTemperature(ready.current, preferences)}<span>{preferences.temperatureUnit}</span></div>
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
    {station && <StationReadings station={station} preferences={preferences} now={now.getTime()} />}
    {days.length > 0 && <WeekOutlook days={days} now={now} preferences={preferences} />}
    <WeatherRadar enabled={active} location={data.location} preferences={preferences} />
    {active && snow && snowLayer}
  </section>;
}
