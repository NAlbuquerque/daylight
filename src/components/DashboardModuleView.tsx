import { Button } from '../ui/Controls';
import { Panel } from '../ui/Panel';
import type { ModuleId, RegionalPreferences } from '../domain/dashboard';
import { formatTemperature, formatTime } from '../lib/format';
import { Clock } from './Clock';

type WeatherData =
  | { status: 'ready'; current: number; high: number }
  | { status: 'offline' };

type AgendaEvent = { startsAt: string; title: string; detail: string; color?: 'orange' | 'pink' };
type AgendaData =
  | { status: 'ready'; events: readonly AgendaEvent[] }
  | { status: 'offline' };

export interface DashboardModuleData {
  clock?: Date;
  weather?: WeatherData;
  agenda?: AgendaData;
}

const sampleWeather: WeatherData = { status: 'ready', current: 13, high: 16 };
const sampleAgenda: AgendaData = {
  status: 'ready',
  events: [
    { startsAt: '2026-12-06T08:00:00-05:00', title: 'School — A Day', detail: 'Drop-off' },
    { startsAt: '2026-12-06T15:30:00-05:00', title: 'Softball practice', detail: 'Riverside Field', color: 'orange' },
    { startsAt: '2026-12-06T18:15:00-05:00', title: 'Dinner at home', detail: 'Taco night', color: 'pink' },
  ],
};

function Weather({ preferences, data }: { preferences: RegionalPreferences; data: WeatherData }) {
  if (data.status === 'offline') {
    return <Panel as="article" className="module weather"><h2>Weather</h2><p>Forecast unavailable.</p></Panel>;
  }
  return (
    <Panel as="article" className="module weather">
      <p>Good morning</p>
      <h2>Sunny now.<br />Busy later.</h2>
      <span className="sun" aria-hidden="true" />
      <strong>{formatTemperature(data.current, preferences)}</strong>
      <small>High {formatTemperature(data.high, preferences)}</small>
    </Panel>
  );
}

function Agenda({ preferences, data }: { preferences: RegionalPreferences; data: AgendaData }) {
  return (
    <Panel as="article" className="module agenda">
      <header>
        <h2>Today</h2>
        {data.status === 'ready' && data.events.length
          ? <span>{data.events.length === 1 ? '1 event' : `${data.events.length} events`}</span>
          : null}
      </header>
      {data.status === 'offline' ? <p>Schedule unavailable.</p> : data.events.length === 0 ? <p>No events today.</p> : (
        <ol>
          {data.events.map((event) => (
            <li key={`${event.startsAt}-${event.title}`}>
              <time dateTime={event.startsAt}>{formatTime(new Date(event.startsAt), preferences)}</time>
              <i className={event.color} aria-hidden="true" />
              <div><b>{event.title}</b><small>{event.detail}</small></div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function Home() {
  return <Panel as="article" className="module home"><header><h2>Home, ready</h2><span>All good</span></header><div className="controls"><Button variant="soft">Living room<small>Lights on</small></Button><Button type="button">Pool<small>78° · normal</small></Button><Button variant="soft">Sonos<small>Kitchen music</small></Button><Button type="button">Front door<small>Locked</small></Button></div></Panel>;
}

function Countdown() {
  return <Panel as="article" className="module countdown"><header><h2>Next up</h2><span>Family fun</span></header><div><strong>13</strong><span>days to<br />Christmas</span></div><p>Groceries: 6 items before dinner.</p><i className="pet" /></Panel>;
}

export function DashboardModuleView({ id, preferences, data }: {
  id: ModuleId;
  preferences: RegionalPreferences;
  data?: DashboardModuleData;
}) {
  switch (id) {
    case 'clock': return <Clock preferences={preferences} sampleTime={data?.clock} />;
    case 'weather': return <Weather preferences={preferences} data={data?.weather ?? sampleWeather} />;
    case 'agenda': return <Agenda preferences={preferences} data={data?.agenda ?? sampleAgenda} />;
    case 'home': return <Home />;
    case 'countdown': return <Countdown />;
  }
}
