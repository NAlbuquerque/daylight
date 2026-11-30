import { SonosCard } from '../modules/sonos/Sonos';
import type { SonosControls, SonosState } from '../modules/sonos/types';
import { CountdownPet } from '../modules/countdown/CountdownPet';
import { Button } from '../ui/Controls';
import { Panel } from '../ui/Panel';
import type { DashboardConfiguration, ModuleId, RegionalPreferences } from '../domain/dashboard';
import { Weather, type WeatherData } from '../modules/weather/Weather';
import { Clock } from './Clock';
import { TodayCard } from '../modules/today/TodayCard';
import type { TravelEstimate } from '../modules/today/travel';
import { calendarPreference, upcomingDays, upcomingEventLimit, type CalendarInfo, type TodayData, type UpcomingData, type WeekAhead } from '../modules/today/events';
import { todayFixtures } from '../modules/today/fixtures';
import { defaultTodaySettings } from '../modules/today/settings';

export interface DashboardModuleData {
  clock?: Date;
  sonos?: SonosState;
  weather?: WeatherData;
  agenda?: TodayData;
  travel?: TravelEstimate | null;
  calendars?: readonly CalendarInfo[];
  upcoming?: UpcomingData;
  week?: WeekAhead;
}

function Home() {
  return <Panel as="article" className="module home"><header><h2>Home, ready</h2><span>All good</span></header><div className="controls"><Button variant="soft">Living room<small>Lights on</small></Button><Button type="button">Pool<small>78° · normal</small></Button><Button variant="soft">Sonos<small>Kitchen music</small></Button><Button type="button">Front door<small>Locked</small></Button></div></Panel>;
}

function Countdown({ data, settings }: { data?: DashboardModuleData; settings: typeof defaultTodaySettings }) {
  const { agenda, calendars, upcoming } = data ?? {};
  const active = calendars?.filter((calendar) => calendarPreference(calendar, settings).enabled);
  const events = upcoming?.status === 'ready'
    ? upcoming.events.filter((entry) => entry.dedicated || active?.some(({ id }) => id === entry.calendar)).slice(0, upcomingEventLimit)
    : [];
  const message = !agenda ? 'Connect a calendar to see what’s next.'
    : agenda.status === 'wall-only' ? 'Upcoming events are available on the wall display.'
    : agenda.status === 'offline' || upcoming?.status === 'offline' ? 'Upcoming events unavailable.'
    : !upcoming ? 'Checking upcoming events…'
    : `No countdown events in the next ${upcomingDays} days.`;
  return (
    <Panel as="article" className="module countdown" aria-label="Next up">
      <header className="countdown-heading"><h2>Next up</h2><CountdownPet eventType={events[0]?.eventType} /></header>
      {events.length ? (
        <ul className="countdown-events" role="list">
          {events.map((event) => (
            <li key={event.id}>
              <div className="countdown-days"><strong>{event.days}</strong> {event.days === 1 ? 'day' : 'days'}</div>
              <div className="countdown-title">
                <b>{event.title}</b>
                {event.eventType && event.eventType !== event.title ? <small>{event.eventType}</small> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : <p>{message}</p>}
    </Panel>
  );
}

export function DashboardModuleView({ id, preferences, data, moduleSettings, onOpenWeather, onOpenSonos, sonosControls }: {
  id: ModuleId;
  onOpenWeather?: () => void;
  onOpenSonos?: () => void;
  sonosControls?: SonosControls;
  preferences: RegionalPreferences;
  data?: DashboardModuleData;
  moduleSettings?: Pick<DashboardConfiguration['moduleSettings'], 'agenda'>;
}) {
  switch (id) {
    case 'sonos': return <SonosCard state={data?.sonos} onOpen={onOpenSonos} controls={sonosControls} />;
    case 'clock': return <Clock preferences={preferences} sampleTime={data?.clock} />;
    case 'weather': return <Weather preferences={preferences} data={data?.weather} sampleTime={data?.clock} onOpen={onOpenWeather} />;
    case 'agenda': return <TodayCard preferences={preferences} data={data?.agenda ?? todayFixtures.typical.data} calendars={data?.calendars} travel={data?.travel} previewTime={data?.clock} week={data?.week} settings={moduleSettings?.agenda ?? defaultTodaySettings} />;
    case 'home': return <Home />;
    case 'countdown': return <Countdown data={data} settings={moduleSettings?.agenda ?? defaultTodaySettings} />;
  }
}
