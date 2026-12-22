import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatTemperature, formatTime, formatWind } from '../../lib/format';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { type ForecastDay, weatherConditions } from './forecast';
import { ConditionIcon } from './ConditionIcon';
import { HourlyWeatherChart } from './HourlyWeatherChart';
import { WeatherSheet } from './WeatherSheet';

function temperatureColor(value: number) {
  return `hsl(${Math.max(6, Math.min(225, 181 - value * 5))} 79% 54%)`;
}

function DayDetails({ day, preferences }: { day: ForecastDay; preferences: RegionalPreferences }) {
  const time = (value: number) => formatTime(new Date(value), preferences);
  const temp = (value: number) => formatTemperature(value, preferences);
  const values = (key: 'humidity' | 'gusts' | 'wind' | 'precipitation') => day.hours.flatMap(hour => hour[key] ?? []);
  const humidity = values('humidity');
  const wind = values('wind');
  const gusts = values('gusts');
  const chance = Math.max(...values('precipitation'));
  const peak = day.hours.find(hour => hour.precipitation === chance);
  const imperial = preferences.temperatureUnit === 'F';
  const amount = day.amount === undefined ? undefined : new Intl.NumberFormat(preferences.locale, {
    maximumFractionDigits: imperial ? 2 : 1,
  }).format(imperial ? day.amount / 25.4 : day.amount);
  return <>
    <div className="weather-day-summary">
      <h2><ConditionIcon condition={day.condition} /> {weatherConditions[day.condition].label} · High {temp(day.high)}{day.low !== undefined && ` · Low ${temp(day.low)}`}</h2>
      {peak && peak.precipitation !== undefined && <p>{peak.precipitation >= 20
        ? `Precipitation chance peaks at ${peak.precipitation}% around ${time(peak.time)}.`
        : 'Low chance of precipitation during forecast hours.'}
        {gusts.length > 0 && ` Gusts up to ${formatWind(Math.max(...gusts), preferences)}.`}</p>}
    </div>
    {day.hours.length > 1 ? <HourlyWeatherChart hours={day.hours} day={day} preferences={preferences} />
      : <p>Hourly details unavailable.</p>}
    <dl className="weather-day-stats">
      {day.probability !== undefined && <div><dt>Precipitation chance</dt><dd>{day.probability}%</dd></div>}
      {amount !== undefined && <div><dt>Total precipitation</dt><dd>{amount} {imperial ? 'in' : 'mm'}</dd></div>}
      {day.sunrise !== undefined && <div><dt>Sunrise</dt><dd>{time(day.sunrise)}</dd></div>}
      {day.sunset !== undefined && <div><dt>Sunset</dt><dd>{time(day.sunset)}</dd></div>}
      {humidity.length > 0 && <div><dt>Humidity</dt><dd>{Math.min(...humidity)}–{Math.max(...humidity)}%</dd></div>}
      {day.uvIndex !== undefined && <div><dt>Peak UV index</dt><dd>{Math.round(day.uvIndex)}</dd></div>}
      {wind.length > 0 && <div><dt>Peak wind</dt><dd>{formatWind(Math.max(...wind), preferences)}</dd></div>}
      {gusts.length > 0 && <div><dt>Peak gusts</dt><dd>{formatWind(Math.max(...gusts), preferences)}</dd></div>}
    </dl>
  </>;
}

export function WeatherOutlook({ days, current, preferences, today }: {
  days: ForecastDay[]; current: number; preferences: RegionalPreferences; today: string;
}) {
  const [selected, select] = useState<string>();
  const start = useRef<number | null>(null);
  const index = days.findIndex(day => day.date === selected);
  const day = days[index];
  const weekday = new Intl.DateTimeFormat(preferences.locale, { weekday: 'short', timeZone: 'UTC' });
  const full = new Intl.DateTimeFormat(preferences.locale, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const bottom = Math.min(...days.map(({ high, low }) => low ?? high));
  const top = Math.max(...days.map(({ high }) => high));
  const position = (value: number) => Math.max(0, Math.min(100, (value - bottom) / Math.max(1, top - bottom) * 100)) + '%';
  return <Panel as="section" className="weather-station-panel weather-outlook" aria-labelledby="weather-outlook-heading">
    <h2 id="weather-outlook-heading">{days.length}-day forecast</h2>
    <ul>{days.map(({ date, high, low, condition, probability }) => {
      const label = date === today ? 'Today' : weekday.format(Date.parse(date));
      const description = [
        full.format(Date.parse(date)), weatherConditions[condition].label, `high ${formatTemperature(high, preferences)}`,
        low !== undefined && `low ${formatTemperature(low, preferences)}`,
        probability !== undefined && `${probability}% chance of precipitation`,
      ].filter(Boolean).join(', ');
      return <li key={date}>
        <Button variant="quiet" aria-haspopup="dialog"
          aria-label={description}
          onClick={() => select(date)}>
          <strong>{label}</strong>
          <span><ConditionIcon condition={condition} />{probability !== undefined && probability >= 20 && <small>{probability}%</small>}</span>
          <span>{low === undefined ? '—' : formatTemperature(low, preferences)}</span>
          <span className="weather-outlook-range" aria-hidden="true">
            <i style={{ left: position(low ?? high), right: `calc(100% - ${position(high)})`,
              background: `linear-gradient(to right, ${temperatureColor(low ?? high)}, ${temperatureColor(high)})` }} />
            {date === today && <b style={{ left: position(current) }} />}
          </span>
          <b>{formatTemperature(high, preferences)}</b><ChevronRight aria-hidden="true" size={16} />
        </Button>
      </li>;
    })}</ul>
    {day && <WeatherSheet label={full.format(Date.parse(day.date))} onClose={() => select(undefined)}>
      <div className="weather-date-picker">
        <Button shape="circle" aria-label="Previous day" disabled={!index} onClick={() => select(days[index - 1].date)}><ChevronLeft /></Button>
        <div>{days.map(({ date }) => <Button key={date} variant="quiet" aria-pressed={date === selected}
          aria-label={full.format(Date.parse(date))} ref={node => { if (node && date === selected) node.scrollIntoView?.({ inline: 'center', block: 'nearest' }); }}
          onClick={() => select(date)}>{weekday.format(Date.parse(date))}<strong>{Number(date.slice(-2))}</strong></Button>)}</div>
        <Button shape="circle" aria-label="Next day" disabled={index === days.length - 1} onClick={() => select(days[index + 1].date)}><ChevronRight /></Button>
      </div>
      <div className="weather-day-body" onPointerDown={event => {
        start.current = (event.target as Element).closest('input,button') ? null : event.clientX;
      }} onPointerUp={event => {
        if (start.current === null) return;
        const delta = start.current - event.clientX;
        const next = days[index + Math.sign(delta)];
        if (next && Math.abs(delta) > 60) select(next.date);
        start.current = null;
      }}>
        <DayDetails day={day} preferences={preferences} />
      </div>
    </WeatherSheet>}
  </Panel>;
}
