import '../modules/countdown/countdown.css';
import { DailyWord } from '../modules/word/DailyWord';
import type { Word } from '../modules/word/deck';
import { Skeleton } from '../ui/Skeleton';
import '../modules/photos/photos.css';
import { CalendarDays, Cake, Ghost, Heart, Images, Sparkles, TreePine } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { HomeCard } from '../modules/home/HomeCard';
import type { DoorControls, HomeControls, HomeSnapshot, ThermostatHistory } from '../modules/home/types';
import { SonosCard } from '../modules/sonos/Sonos';
import type { SonosControls, SonosFavoriteControls, SonosState } from '../modules/sonos/types';
import { CountdownCounter } from '../modules/countdown/CountdownCounter';
import { CountdownTime } from '../modules/countdown/CountdownTime';
import { countdownDisplay } from '../modules/countdown/timing';
import { useCountdownTime } from '../modules/countdown/useCountdownTime';
import type { CountdownEventType } from '../modules/countdown/eventTypes';
import { useCountdownEntries } from '../modules/countdown/useCountdownEntries';
import { formatTime } from '../lib/format';
import { Button } from '../ui/Controls';
import { Panel } from '../ui/Panel';
import type { DashboardConfiguration, ModuleId, ModuleSize, RegionalPreferences } from '../domain/dashboard';
import { Weather, type WeatherData } from '../modules/weather/Weather';
import { Clock } from './Clock';
import { TimeWeather } from '../modules/weather/TimeWeather';
import { MealsCard } from '../modules/meals/MealsCard';
import type { MealPlan } from '../modules/meals/plan';
import { TodayCard } from '../modules/today/TodayCard';
import type { TravelEstimate } from '../modules/today/travel';
import { upcomingDays, upcomingEventLimit, type CalendarInfo, type TodayData, type UpcomingData, type WeekAhead } from '../modules/today/events';
import { todayFixtures } from '../modules/today/fixtures';
import { defaultTodaySettings } from '../modules/today/settings';

export interface DashboardModuleData {
  word?: Word;
  clock?: Date;
  home?: HomeSnapshot;
  thermostatHistory?: ThermostatHistory | null;
  sonos?: SonosState;
  weather?: WeatherData;
  agenda?: TodayData;
  refreshFailed?: boolean;
  travel?: TravelEstimate | null;
  calendars?: readonly CalendarInfo[];
  upcoming?: UpcomingData;
  week?: WeekAhead;
  photo?: string | null;
  meals?: MealPlan;
}

const countdownCelebrations = {
  Birthday: { theme: 'birthday', greeting: 'Happy birthday!', Icon: null },
  Christmas: { theme: 'christmas', greeting: 'Merry Christmas!', Icon: TreePine },
  'New Year’s': { theme: 'new-year', greeting: 'Happy New Year!', Icon: Sparkles },
  Halloween: { theme: 'halloween', greeting: 'Happy Halloween!', Icon: Ghost },
  'Valentine’s Day': { theme: 'valentines', greeting: 'Happy Valentine’s Day!', Icon: Heart },
} satisfies Record<CountdownEventType, { theme: string; greeting: string; Icon: typeof Heart | null }>;

function renderCountdown(reading: ReturnType<typeof countdownDisplay>['reading'], format: Intl.NumberFormat, onTap: () => void) {
  return reading.unit === 'days'
    ? <CountdownCounter key={reading.value} days={reading.value} format={format} onTap={onTap} />
    : <CountdownTime reading={reading} format={format} />;
}

function Countdown({ data, size, settings, preferences }: {
  size: ModuleSize;
  data?: DashboardModuleData;
  settings: typeof defaultTodaySettings;
  preferences: RegionalPreferences;
}) {
  const [showDates, setShowDates] = useState(false);
  const eventListId = useId();
  const toggleDates = () => setShowDates((visible) => !visible);
  const { locale, timeZone } = preferences;
  const { dateFormat, allDayFormat, countFormat } = useMemo(() => {
    const options: Intl.DateTimeFormatOptions = showDates ? { dateStyle: 'medium' }
      : { weekday: 'short', month: 'short', day: 'numeric' };
    return {
      dateFormat: new Intl.DateTimeFormat(locale, { ...options, timeZone }),
      allDayFormat: new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }),
      countFormat: new Intl.NumberFormat(locale),
    };
  }, [locale, timeZone, showDates]);
  const { agenda, calendars, upcoming } = data ?? {};
  const entries = useCountdownEntries(upcoming, calendars, settings, timeZone);
  const limit = size === 'small' || size === 'medium' ? 1 : upcomingEventLimit;
  const now = useCountdownTime(entries, limit, timeZone, data?.clock);
  const events = entries.filter(({ expiresAt }) => expiresAt > now).slice(0, limit);
  const message = !agenda ? 'Connect a calendar to see what’s next.'
    : agenda.status === 'wall-only' ? 'Upcoming events are available on the wall display.'
    : agenda.status === 'offline' || upcoming?.status === 'offline' ? 'Upcoming events unavailable.'
    : `No countdown events in the next ${upcomingDays} days.`;
  return (
    <Panel as="article" className="module countdown" aria-label="Next up">
      {(data?.refreshFailed || (upcoming?.status === 'ready' && upcoming.stale)) && <small role="status">Countdown may be out of date.</small>}
      {agenda?.status === 'loading' || (agenda?.status === 'ready' && !upcoming) ? <Skeleton label="Loading upcoming events" /> : events.length ? (
        <ul className="countdown-events" id={eventListId} role="list">
          {events.map(({ event, deadline }, index) => {
            const theme = event.eventType && countdownCelebrations[event.eventType];
            const celebration = now >= deadline ? theme : undefined;
            const Badge = theme?.Icon ?? (theme ? Cake : CalendarDays);
            const date = new Date(event.startsAt);
            const allDay = event.startsAt.length === 10;
            const Icon = celebration?.Icon;
            return (
              <li key={event.id} className={index === 0 ? 'countdown-featured' : undefined}
                data-countdown-theme={theme?.theme} data-celebrating={!!celebration}>
                <div className="countdown-details">
                  {!celebration && <Badge className="countdown-badge" aria-hidden="true" />}
                  <b className="countdown-title" title={event.title}>{event.title}</b>
                  <time dateTime={event.startsAt}>
                    {(allDay ? allDayFormat : dateFormat).format(date)}
                    {showDates && !allDay && <span>{formatTime(date, preferences)}</span>}
                  </time>
                </div>
                {celebration ? <>
                  <div className="countdown-celebration-greeting">{celebration.greeting}</div>
                  <div className="countdown-celebration-art" aria-hidden="true">
                    {Icon ? <Icon strokeWidth={1.5} /> : <>
                      <span className="countdown-balloon" />
                      <span className="countdown-balloon" />
                      <span className="countdown-balloon" />
                    </>}
                  </div>
                </> : renderCountdown(countdownDisplay(event.startsAt, deadline, now, timeZone).reading, countFormat, toggleDates)}
              </li>
            );
          })}
        </ul>
      ) : <div className="countdown-empty"><p>{message}</p></div>}
      {events.length > 0 && (
        <Button className="ui-module-trigger countdown-trigger" variant="quiet"
          aria-label={showDates ? 'Show short countdown dates' : 'Show full countdown dates and times'}
          aria-expanded={showDates} aria-controls={eventListId} onClick={toggleDates} />
      )}
    </Panel>
  );
}

export function DashboardModuleView({ id, size, preferences, data, moduleSettings, onOpenPhotos, onOpenHome, homeControls, frontDoor, onOpenWeather, onOpenCalendar, onOpenSonos, sonosControls, sonosFavorites }: {
  id: ModuleId;
  size: ModuleSize;
  onOpenPhotos?: () => void;
  onOpenHome?: () => void;
  homeControls?: HomeControls;
  frontDoor?: Pick<DoorControls, 'status' | 'open'>;
  onOpenWeather?: () => void;
  onOpenCalendar?: () => void;
  onOpenSonos?: () => void;
  sonosControls?: SonosControls;
  sonosFavorites?: SonosFavoriteControls;
  preferences: RegionalPreferences;
  data?: DashboardModuleData;
  moduleSettings?: Pick<DashboardConfiguration['moduleSettings'], 'agenda' | 'sonos' | 'home'>;
}) {
  switch (id) {
    case 'sonos': return <SonosCard state={data?.sonos} onOpen={onOpenSonos} controls={sonosControls}
      favorites={sonosFavorites} layout={moduleSettings?.sonos?.layout} />;
    case 'word': return <DailyWord timeZone={preferences.timeZone} sample={data?.word} />;
    case 'clock': return <Clock preferences={preferences} sampleTime={data?.clock} />;
    case 'time-weather': return <TimeWeather preferences={preferences} data={data?.weather} sampleTime={data?.clock} onOpen={onOpenWeather} />;
    case 'weather': return <Weather preferences={preferences} data={data?.weather} sampleTime={data?.clock} onOpen={onOpenWeather} />;
    case 'agenda': return <TodayCard preferences={preferences} data={data?.agenda ?? todayFixtures.typical.data} calendars={data?.calendars}
      refreshFailed={data?.refreshFailed} travel={data?.travel} previewTime={data?.clock} week={data?.week} fillUpcoming={size === 'tall'}
      settings={moduleSettings?.agenda ?? defaultTodaySettings} onOpen={onOpenCalendar} />;
    case 'home': return <HomeCard door={frontDoor} preferences={preferences} snapshot={data?.home} settings={moduleSettings?.home}
      controls={homeControls} onOpen={onOpenHome} thermostatHistory={data?.thermostatHistory} />;
    case 'photos': return <Panel as="article" className="module photos-card">
      {data?.photo === null ? <Skeleton label="Loading photos" /> : data?.photo ? <img src={data.photo} alt="" /> : <Images size={36} aria-hidden="true" />}
      <h2>Photos</h2>
      {onOpenPhotos && <Button className="ui-module-trigger" variant="quiet" aria-label="Open Photos" onClick={onOpenPhotos} />}
    </Panel>;
    case 'meals': return <MealsCard plan={data?.meals} size={size} locale={preferences.locale} />;
    case 'countdown': return <Countdown data={data} size={size} preferences={preferences} settings={moduleSettings?.agenda ?? defaultTodaySettings} />;
  }
}
