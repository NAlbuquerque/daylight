import { useId, useState } from 'react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatTemperature, formatTime, formatWind } from '../../lib/format';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { Moon, Sun } from 'lucide-react';
import { weatherConditions, type ForecastDay, type HourlyWeather } from './forecast';

const metrics = [
  { id: 'temperature', label: 'Temperature' },
  { id: 'precipitation', label: 'Precipitation' },
  { id: 'wind', label: 'Wind' },
  { id: 'feelsLike', label: 'Feels like' },
  { id: 'humidity', label: 'Humidity' },
  { id: 'uvIndex', label: 'UV' },
] as const;
type Metric = typeof metrics[number]['id'];

export function ConditionIcon({ condition, night }: Pick<HourlyWeather, 'condition' | 'night'>) {
  if (!condition) return null;
  const Icon = weatherConditions[condition].Icon ?? (night ? Moon : Sun);
  return <Icon className="weather-symbol" data-kind={night && condition === 'sunny' ? 'night' : condition}
    role="img" aria-label={night && condition === 'sunny' ? 'Clear' : weatherConditions[condition].label} />;
}

export function HourlyWeatherChart({ hours, preferences, day }: {
  hours: HourlyWeather[]; preferences: RegionalPreferences; day?: ForecastDay;
}) {
  const heading = useId();
  const [cursor, setCursor] = useState<number>();
  const [metric, setMetric] = useState<Metric>('temperature');
  const available = metrics.slice(0, day ? metrics.length : 3).filter(({ id }) => hours.some((hour) => hour[id] !== undefined));
  const selected = available.find(({ id }) => id === metric) ?? available[0];
  if (!selected || hours.length < 2) return day ? <p>Hourly details unavailable.</p> : null;
  const values = hours.map((hour) => hour[selected.id]);
  const valid = values.filter((value) => value !== undefined);
  const low = Math.min(...valid);
  const high = Math.max(...valid);
  const temperature = selected.id === 'temperature' || selected.id === 'feelsLike';
  const percent = selected.id === 'precipitation' || selected.id === 'humidity';
  const min = temperature ? Math.floor((low - 1) / 5) * 5 : 0;
  const max = percent ? 100 : Math.max(min + 5, Math.ceil((high + 1) / 5) * 5);
  const formatter = (value: number) => temperature ? formatTemperature(value, preferences)
    : selected.id === 'wind' ? formatWind(value, preferences) : `${Math.round(value)}${percent ? '%' : ''}`;
  const segments: { x: number; y: number }[][] = [];
  let segment: { x: number; y: number }[] = [];
  values.forEach((value, index) => {
    if (value === undefined) {
      if (segment.length) segments.push(segment);
      segment = [];
      return;
    }
    segment.push({ x: index / (hours.length - 1) * 100, y: 92 - (value - min) / (max - min) * 84 });
  });
  if (segment.length) segments.push(segment);
  const index = Math.min(cursor ?? values.indexOf(high), hours.length - 1);
  const reading = values[index];
  const time = (timestamp: number) => formatTime(new Date(timestamp), preferences);
  const readout = time(hours[index].time) + ' · ' + (reading === undefined ? 'Unavailable' : formatter(reading));
  const position = (timestamp: number) => (timestamp - hours[0].time) / (hours.at(-1)!.time - hours[0].time) * 100;
  const clock = new Intl.DateTimeFormat(preferences.locale, {
    timeZone: preferences.timeZone, hour: 'numeric', hour12: preferences.timeFormat === '12h',
  });
  const tickIndexes = [...new Set([0, Math.round((hours.length - 1) / 3), Math.round((hours.length - 1) * 2 / 3), hours.length - 1])];
  return <Panel as="section" className="weather-station-panel" aria-labelledby={heading}>
    <header className="weather-station-heading">
      <h2 id={heading}>{day ? 'Hourly details' : 'Next 12 hours'}</h2>
      <div className="weather-hourly-metrics" role="group" aria-label="Hourly forecast metric">
        {available.map(({ id, label }) => <Button key={id} variant="quiet" aria-pressed={id === selected.id}
          onClick={() => setMetric(id)}>{label}</Button>)}
      </div>
    </header>
    {!day ? <ol className="weather-strip">
      {hours.map((hour, i) => <li key={hour.time}>
        <span>{i === 0 ? 'Now' : clock.format(hour.time)}</span>
        <ConditionIcon {...hour} />
        <strong>{values[i] === undefined ? '—' : formatter(values[i])}</strong>
        {selected.id === 'temperature' && (hour.precipitation ?? 0) >= 20 && <small>{hour.precipitation}%</small>}
      </li>)}
    </ol> : <>
    <p aria-live="polite"><ConditionIcon {...hours[index]} /> {cursor === undefined ? 'Peak · ' : ''}{readout}</p>
    <div className="weather-hourly-chart">
      <div className="weather-hourly-scale" aria-hidden="true">{[max, (min + max) / 2, min].map((value) => <span key={value}>{formatter(value)}</span>)}</div>
      <div className="weather-hourly-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${selected.label} ranges from ${formatter(low)} to ${formatter(high)}`}>
          <path className="weather-hourly-grid" d="M0 8 H100 M0 50 H100 M0 92 H100" fill="none" vectorEffect="non-scaling-stroke" />
          {segments.map((points) => {
            const first = points[0];
            if (points.length === 1) return <circle key={first.x} className="weather-hourly-dot" cx={first.x} cy={first.y} r="1" />;
            const line = points.map(({ x, y }, index) => `${index ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join(' ');
            return <g key={first.x}>
              <path className="weather-hourly-fill" d={`${line} L${points[points.length - 1].x.toFixed(2)} 92 L${first.x.toFixed(2)} 92 Z`} />
              <path className="weather-hourly-line" d={line} fill="none" vectorEffect="non-scaling-stroke" />
            </g>;
          })}
          {[day.sunrise, day.sunset].map(timestamp => timestamp !== undefined && position(timestamp) >= 0 && position(timestamp) <= 100 &&
            <line key={timestamp} x1={position(timestamp)} x2={position(timestamp)} y1="0" y2="100" stroke="var(--station-sun)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />)}
        </svg>
        <div className="weather-cursor" style={{ left: index / (hours.length - 1) * 100 + '%' }} />
        <input type="range" aria-label="Inspect hour" aria-valuetext={readout} min={0} max={hours.length - 1}
          value={index} onChange={event => setCursor(Number(event.target.value))} />
        <div className="weather-hourly-times">{tickIndexes.map((index) => <time key={hours[index].time}
          dateTime={new Date(hours[index].time).toISOString()}>{formatTime(new Date(hours[index].time), preferences)}</time>)}</div>
      </div>
    </div>
    </>}
  </Panel>;
}
