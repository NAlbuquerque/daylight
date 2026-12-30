import { Skeleton } from '../../ui/Skeleton';
import { Moon, Sun } from 'lucide-react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatClock, formatTemperature } from '../../lib/format';
import { useClockTime } from '../../lib/useClockTime';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { sampleWeather, weatherConditions, type WeatherData } from './forecast';
import { WeatherAlertBadge } from './WeatherAlerts';
import { skyAt } from './sky';
import { WeatherSky } from './WeatherSky';
import './time-weather.css';

export function TimeWeather({ preferences, data = sampleWeather, sampleTime, onOpen }: {
  preferences: RegionalPreferences;
  data?: WeatherData;
  sampleTime?: Date;
  onOpen?: () => void;
}) {
  const date = useClockTime(sampleTime);
  const clock = formatClock(date, preferences);
  const temp = (value: number) => formatTemperature(value, preferences);
  const weekday = new Intl.DateTimeFormat(preferences.locale, { weekday: 'short', timeZone: 'UTC' });
  const dateParts = new Intl.DateTimeFormat(preferences.locale, {
    month: 'long', day: 'numeric', year: 'numeric', timeZone: preferences.timeZone, calendar: 'gregory',
  }).formatToParts(date);
  const datePart = (type: 'month' | 'day' | 'year') => dateParts.find((entry) => entry.type === type)?.value;
  const dateLabel = `${datePart('month')}, ${datePart('day')} ${datePart('year')}`;
  const localDate = new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: 'numeric', day: 'numeric', timeZone: preferences.timeZone,
  }).formatToParts(date);
  const part = (type: string) => Number(localDate.find((entry) => entry.type === type)?.value);
  const current = data.status === 'ready' ? weatherConditions[data.condition] : null;
  const sky = skyAt(date, preferences.timeZone, data);
  const clearNight = sky.moon && data.status === 'ready' && data.condition === 'sunny';
  const CurrentIcon = current?.Icon ?? (clearNight ? Moon : Sun);
  const rainSoon = data.status === 'ready' && !data.forecastStale
    && data.rainExpectedBy !== undefined && date.getTime() < data.rainExpectedBy;

  return (
    <Panel as="article" className="module time-weather" aria-label="Time & Weather" onClick={onOpen}>
      <WeatherSky {...sky} condition={data.status === 'ready' ? data.condition : undefined} />
      <div className="time-weather-main">
        <p className="time-weather-date">{dateLabel}</p>
        <div className="time-weather-clock">
          <time dateTime={date.toISOString()} aria-label={clock.label}>
            <span>{clock.time}</span>
            {clock.period && <small>{clock.period}</small>}
          </time>
        </div>
        {data.status === 'ready' && current ? (
          <div className="time-weather-now">
            <strong><CurrentIcon aria-hidden="true" /> {temp(data.current)}{preferences.temperatureUnit}</strong>
            <p>{clearNight ? 'Clear' : current.label}{rainSoon && ' · Rain soon'}</p>
            <p>High {temp(data.high)}{data.low !== undefined && <> · Low {temp(data.low)}</>}</p>
          </div>
        ) : data.status === 'loading' ? <Skeleton label="Loading weather" /> : <p>Weather unavailable</p>}
      </div>
      <WeatherAlertBadge alerts={data.alerts} />
      {data.status === 'ready' && data.tomorrow && (
        <p className="time-weather-tomorrow">Tomorrow · {weatherConditions[data.tomorrow.condition].label} · {temp(data.tomorrow.high)}</p>
      )}
      {data === sampleWeather && <p className="time-weather-source">Sample weather</p>}
      {data.status === 'ready' && data.week?.length === 7 && (
        <table className="time-weather-week">
          <caption>7-day forecast</caption>
          <thead><tr>{data.week.map((_, index) => (
            <th key={index} scope="col">{index === 0 ? 'Today' : weekday.format(Date.UTC(part('year'), part('month') - 1, part('day') + index))}</th>
          ))}</tr></thead>
          <tbody><tr>{data.week.map(({ condition, high, low }, index) => {
            const { Icon, label } = weatherConditions[condition];
            const ForecastIcon = Icon ?? Sun;
            return <td key={index} aria-label={`${label}, high ${temp(high)}${low === undefined ? '' : `, low ${temp(low)}`}`}>
              <ForecastIcon aria-hidden="true" />
              <strong>{temp(high)}</strong>
              <span>{low === undefined ? '—' : temp(low)}</span>
            </td>;
          })}</tr></tbody>
        </table>
      )}
      {onOpen && <Button className="ui-module-trigger time-weather-open" variant="quiet" aria-label="Open Weather" />}
    </Panel>
  );
}
