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

function WeatherFace({ forecast, preferences, label, current, tomorrow, hidden }: {
  forecast: DailyForecast;
  preferences: RegionalPreferences;
  label: string;
  current?: number;
  tomorrow?: boolean;
  hidden: boolean;
}) {
  const { label: condition, Icon } = weatherConditions[forecast.condition];
  return (
    <section className="module weather weather-face" data-condition={forecast.condition}
      data-tomorrow={tomorrow} aria-label={tomorrow ? 'Tomorrow’s weather' : 'Today’s weather'} aria-hidden={hidden}>
      <p>{label}</p>
      <h2>{condition}</h2>
      {Icon ? <Icon className="weather-condition-icon" aria-hidden="true" strokeWidth={1.45} /> : <span className="sun" aria-hidden="true" />}
      {current === undefined ? <p className="weather-tomorrow-high">High {formatTemperature(forecast.high, preferences)}</p> : (
        <>
          <strong>{formatTemperature(current, preferences)}</strong>
          <small>High {formatTemperature(forecast.high, preferences)}</small>
        </>
      )}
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
  const gesture = useRef<{ pointer: number; x: number; y: number; dragging: boolean } | null>(null);
  const suppressTap = useRef(false);
  const automatic = data.status === 'ready' && data.tomorrow ? weatherHandoff(time, preferences.timeZone) : 0;

  function start(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0 || gesture.current) return;
    suppressTap.current = false;
    if (data.status !== 'ready' || !data.tomorrow || (event.target as Element).closest('button, .arranging')) return;
    gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
  }

  function move(event: PointerEvent<HTMLElement>) {
    const drag = gesture.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    const across = Math.abs(event.clientX - drag.x);
    const down = event.clientY - drag.y;
    if (!drag.dragging) {
      if (across > 10 && across > Math.abs(down)) {
        gesture.current = null;
        return;
      }
      if (Math.abs(down) < 8 || Math.abs(down) < across) return;
      drag.dragging = true;
      suppressTap.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    event.stopPropagation();
    const height = event.currentTarget.clientHeight;
    setPeek(Math.max(0, Math.min(1, automatic - down / Math.max(1, height))));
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
  return (
    <Panel as="article" className="module weather-window" aria-label="Weather"
      data-peekable={!!data.tomorrow} data-peeking={peek !== null}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
      onPointerLeave={(event) => { if (!gesture.current?.dragging) finish(event); }}
      onLostPointerCapture={(event) => { if (event.target === event.currentTarget) finish(event); }}
      onClick={onOpen ? open : undefined}
      data-forecast={progress >= 0.5 ? 'tomorrow' : 'today'}
      data-handoff={progress > 0 && progress < 1}
      style={{ '--weather-slide': `${progress * 100}%` } as CSSProperties}>
      <WeatherFace forecast={data} preferences={preferences} label={formatGreeting(time, preferences.timeZone)}
        current={data.current} hidden={progress === 1} />
      {data.tomorrow ? <WeatherFace forecast={data.tomorrow} preferences={preferences} label="Tomorrow"
        tomorrow hidden={progress === 0} /> : null}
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
