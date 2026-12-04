import { useState } from 'react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatTemperature, formatTime } from '../../lib/format';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import type { HourlyWeather } from './forecast';

const metrics = [
  { id: 'temperature', label: 'Temperature' },
  { id: 'precipitation', label: 'Precipitation' },
  { id: 'wind', label: 'Wind' },
] as const;
type Metric = typeof metrics[number]['id'];

export function formatWind(kmh: number, preferences: RegionalPreferences) {
  const imperial = preferences.temperatureUnit === 'F';
  const value = Math.round(imperial ? kmh / 1.609344 : kmh);
  return `${new Intl.NumberFormat(preferences.locale).format(value)} ${imperial ? 'mph' : 'km/h'}`;
}

export function HourlyWeatherChart({ hours, preferences }: { hours: HourlyWeather[]; preferences: RegionalPreferences }) {
  const [metric, setMetric] = useState<Metric>('temperature');
  const available = metrics.filter(({ id }) => hours.some((hour) => hour[id] !== undefined));
  const selected = available.find(({ id }) => id === metric) ?? available[0];
  if (!selected || hours.length < 2) return null;
  const values = hours.map((hour) => hour[selected.id]);
  const valid = values.filter((value) => value !== undefined);
  const low = Math.min(...valid);
  const high = Math.max(...valid);
  const min = selected.id === 'temperature' ? Math.floor((low - 1) / 5) * 5 : 0;
  const max = selected.id === 'precipitation' ? 100 : Math.max(min + 5, Math.ceil((high + 1) / 5) * 5);
  const formatter = (value: number) => selected.id === 'temperature' ? formatTemperature(value, preferences)
    : selected.id === 'wind' ? formatWind(value, preferences) : `${Math.round(value)}%`;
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
  const peak = hours[values.indexOf(high)];
  const tickIndexes = [...new Set([0, Math.round((hours.length - 1) / 3), Math.round((hours.length - 1) * 2 / 3), hours.length - 1])];
  return <Panel as="section" className="weather-station-panel" aria-labelledby="weather-hourly-heading">
    <header className="weather-station-heading">
      <h2 id="weather-hourly-heading">Next 12 hours</h2>
      <div className="weather-hourly-metrics" role="group" aria-label="Hourly forecast metric">
        {available.map(({ id, label }) => <Button key={id} variant="quiet" aria-pressed={id === selected.id}
          onClick={() => setMetric(id)}>{label}</Button>)}
      </div>
    </header>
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
        </svg>
        <div className="weather-hourly-times">{tickIndexes.map((index) => <time key={hours[index].time}
          dateTime={new Date(hours[index].time).toISOString()}>{formatTime(new Date(hours[index].time), preferences)}</time>)}</div>
      </div>
    </div>
    <p>Peak {formatter(high)} at {formatTime(new Date(peak.time), preferences)}</p>
  </Panel>;
}
