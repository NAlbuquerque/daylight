import { Button } from '../ui/Controls';
import { Panel } from '../ui/Panel';
import type { DashboardConfiguration, ModuleId, RegionalPreferences } from '../domain/dashboard';
import { formatTemperature } from '../lib/format';
import { Clock } from './Clock';
import { TodayCard } from '../modules/today/TodayCard';
import type { TravelEstimate } from '../modules/today/travel';
import type { CalendarInfo, TodayData } from '../modules/today/events';
import { todayFixtures } from '../modules/today/fixtures';
import { defaultTodaySettings } from '../modules/today/settings';

type WeatherData =
  | { status: 'ready'; current: number; high: number }
  | { status: 'offline' };

export interface DashboardModuleData {
  clock?: Date;
  weather?: WeatherData;
  agenda?: TodayData;
  travel?: TravelEstimate | null;
  calendars?: readonly CalendarInfo[];
}

const sampleWeather: WeatherData = { status: 'ready', current: 13, high: 16 };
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

function Home() {
  return <Panel as="article" className="module home"><header><h2>Home, ready</h2><span>All good</span></header><div className="controls"><Button variant="soft">Living room<small>Lights on</small></Button><Button type="button">Pool<small>78° · normal</small></Button><Button variant="soft">Sonos<small>Kitchen music</small></Button><Button type="button">Front door<small>Locked</small></Button></div></Panel>;
}

function Countdown() {
  return <Panel as="article" className="module countdown"><header><h2>Next up</h2><span>Family fun</span></header><div><strong>13</strong><span>days to<br />Christmas</span></div><p>Groceries: 6 items before dinner.</p><i className="pet" /></Panel>;
}

export function DashboardModuleView({ id, preferences, data, moduleSettings }: {
  id: ModuleId;
  preferences: RegionalPreferences;
  data?: DashboardModuleData;
  moduleSettings?: Pick<DashboardConfiguration['moduleSettings'], 'agenda'>;
}) {
  switch (id) {
    case 'clock': return <Clock preferences={preferences} sampleTime={data?.clock} />;
    case 'weather': return <Weather preferences={preferences} data={data?.weather ?? sampleWeather} />;
    case 'agenda': return <TodayCard preferences={preferences} data={data?.agenda ?? todayFixtures.typical.data} calendars={data?.calendars} travel={data?.travel} previewTime={data?.clock} settings={moduleSettings?.agenda ?? defaultTodaySettings} />;
    case 'home': return <Home />;
    case 'countdown': return <Countdown />;
  }
}
