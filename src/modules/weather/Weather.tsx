import { ArrowUpRight, Cloud, CloudLightning, CloudRain, CloudSnow } from 'lucide-react';
import { useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatGreeting, formatTemperature, weatherHandoff } from '../../lib/format';
import { useClockTime } from '../../lib/useClockTime';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';

const weatherConditions = {
  sunny: { label: 'Sunny', Icon: null },
  cloudy: { label: 'Cloudy', Icon: Cloud },
  rain: { label: 'Rain', Icon: CloudRain },
  snow: { label: 'Snow', Icon: CloudSnow },
  storm: { label: 'Thunderstorms', Icon: CloudLightning },
} as const;

type DailyForecast = { condition: keyof typeof weatherConditions; high: number };

export type WeatherData =
  | { status: 'ready'; condition: keyof typeof weatherConditions; current: number; high: number; tomorrow?: DailyForecast }
  | { status: 'offline' };

const sampleWeather: WeatherData = {
  status: 'ready', condition: 'sunny', current: 13, high: 16,
  tomorrow: { condition: 'rain', high: 11 },
};

function ConditionIcon({ condition }: { condition: DailyForecast['condition'] }) {
  const { Icon } = weatherConditions[condition];
  return Icon ? <Icon className="weather-condition-icon" aria-hidden="true" strokeWidth={1.45} />
    : <span className="sun" aria-hidden="true" />;
}

function WeatherFace({ forecast, preferences, label, current, tomorrow, hidden, sliding }: {
  forecast: DailyForecast;
  preferences: RegionalPreferences;
  label: string;
  current?: number;
  tomorrow?: boolean;
  hidden: boolean;
  sliding?: boolean;
}) {
  const { label: condition } = weatherConditions[forecast.condition];
  return (
    <section className="module weather weather-face" data-condition={forecast.condition}
      data-tomorrow={tomorrow} aria-label={tomorrow ? 'Tomorrow’s weather' : 'Today’s weather'} aria-hidden={hidden}>
      <div className="weather-face-heading">
        <p>{label}</p>
        <h2>{condition}</h2>
      </div>
      {sliding ? (
        <div className="weather-face-readout">
          <ConditionIcon condition={forecast.condition} />
          <div className="weather-face-temps">
            {current !== undefined && <b>{formatTemperature(current, preferences)}</b>}
            <span>High {formatTemperature(forecast.high, preferences)}</span>
          </div>
        </div>
      ) : <div className="weather-readout">
        <ConditionIcon condition={forecast.condition} />
        {current !== undefined && (
          <>
            <strong>{formatTemperature(current, preferences)}</strong>
            <small>High {formatTemperature(forecast.high, preferences)}</small>
          </>
        )}
      </div>}
      {!sliding && current === undefined && <p className="weather-tomorrow-high">High {formatTemperature(forecast.high, preferences)}</p>}
    </section>
  );
}

export function Weather({ preferences, data = sampleWeather, sampleTime, onOpen }: {
  preferences: RegionalPreferences;
  data?: WeatherData;
  sampleTime?: Date;
  onOpen?: () => void;
}) {
  const time = useClockTime(sampleTime);
  const [peek, setPeek] = useState<number | null>(null);
  const gesture = useRef<{ pointer: number; x: number; y: number; horizontal: boolean; dragging: boolean } | null>(null);
  const suppressTap = useRef(false);
  const reveal = data.status === 'ready' && data.tomorrow ? weatherHandoff(time, preferences.timeZone) : 0;
  const automatic = reveal > 0.5 ? 1 : reveal;

  function start(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0 || gesture.current) return;
    suppressTap.current = false;
    if (data.status !== 'ready' || !data.tomorrow || (event.target as Element).closest('button, .arranging')) return;
    const horizontal = !!event.currentTarget.closest('.size-wide');
    if (horizontal) event.stopPropagation();
    gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, horizontal, dragging: false };
  }

  function move(event: PointerEvent<HTMLElement>) {
    const drag = gesture.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    const horizontal = event.clientX - drag.x;
    const vertical = event.clientY - drag.y;
    const distance = drag.horizontal ? horizontal : vertical;
    const crossDistance = Math.abs(drag.horizontal ? vertical : horizontal);
    if (!drag.dragging) {
      if (crossDistance > 10 && crossDistance > Math.abs(distance)) {
        gesture.current = null;
        return;
      }
      if (Math.abs(distance) < 8 || Math.abs(distance) < crossDistance) return;
      drag.dragging = true;
      suppressTap.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    event.stopPropagation();
    const size = drag.horizontal ? event.currentTarget.clientWidth : event.currentTarget.clientHeight;
    setPeek(Math.max(0, Math.min(1, automatic - distance / Math.max(1, size))));
  }

  function finish(event: PointerEvent<HTMLElement>) {
    if (event.pointerId !== gesture.current?.pointer) return;
    gesture.current = null;
    setPeek(null);
  }

  function open(event: MouseEvent<HTMLElement>) {
    if (!suppressTap.current || event.detail === 0) onOpen?.();
  }

  if (data.status === 'offline') {
    return <Panel as="article" className="module weather" data-condition="offline" onClick={onOpen}>
      <h2>Weather</h2><p>Forecast unavailable.</p>
      {onOpen ? <Button className="weather-open" variant="quiet" aria-label="Open Weather"><ArrowUpRight size={18} /></Button> : null}
    </Panel>;
  }
  const progress = peek ?? automatic;
  const tomorrow = progress > 0.5 ? data.tomorrow : undefined;
  return (
    <Panel as="article" className="module weather-window" aria-label="Weather"
      data-peekable={!!data.tomorrow} data-peeking={peek !== null}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
      onPointerLeave={(event) => { if (!gesture.current?.dragging) finish(event); }}
      onLostPointerCapture={(event) => { if (event.target === event.currentTarget) finish(event); }}
      onClick={onOpen ? open : undefined}
      data-forecast={tomorrow ? 'tomorrow' : 'today'}
      style={{ '--weather-slide': `${progress * 100}%` } as CSSProperties}>
      <WeatherFace forecast={data} preferences={preferences} label={formatGreeting(time, preferences.timeZone)}
        current={data.current} hidden={!!tomorrow} sliding />
      {data.tomorrow ? <WeatherFace forecast={data.tomorrow} preferences={preferences} label="Tomorrow"
        tomorrow hidden={!tomorrow} sliding /> : null}
      {onOpen ? <Button className="weather-open" variant="quiet" aria-label="Open Weather"><ArrowUpRight size={18} /></Button> : null}
    </Panel>
  );
}

export function WeatherApp({ preferences, data = sampleWeather }: { preferences: RegionalPreferences; data?: WeatherData }) {
  return (
    <section className="weather-app" aria-labelledby="weather-app-title">
      <h1 id="weather-app-title">Weather</h1>
      {data.status === 'offline' ? <p>Forecast unavailable.</p> : (
        <Panel className="weather-app-forecast">
          <WeatherFace forecast={data} preferences={preferences} label="Today" current={data.current} hidden={false} />
          {data.tomorrow ? <WeatherFace forecast={data.tomorrow} preferences={preferences} label="Tomorrow" tomorrow hidden={false} /> : null}
        </Panel>
      )}
    </section>
  );
}
