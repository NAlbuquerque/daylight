import { DailyWord } from '../modules/word/DailyWord';
import type { Word } from '../modules/word/deck';
import { Skeleton } from '../ui/Skeleton';
import '../modules/photos/photos.css';
import { Ghost, Heart, Images, Sparkles, TreePine } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { HomeCard } from '../modules/home/HomeCard';
import type { HomeControls, HomeSnapshot, ThermostatHistory } from '../modules/home/types';
import { SonosCard } from '../modules/sonos/Sonos';
import type { SonosControls, SonosFavoriteControls, SonosState } from '../modules/sonos/types';
import { CountdownCounter } from '../modules/countdown/CountdownCounter';
import { CountdownTime } from '../modules/countdown/CountdownTime';
import { countdownWindow, countdownReading } from '../modules/countdown/timing';
import { useCountdownTime } from '../modules/countdown/useCountdownTime';
import type { CountdownEventType } from '../modules/countdown/eventTypes';
import { CountdownPet } from '../modules/countdown/CountdownPet';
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
import { calendarPreference, countdownCalendarMode, upcomingDays, upcomingEventLimit, type CalendarInfo, type TodayData, type UpcomingData, type WeekAhead } from '../modules/today/events';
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

function renderCountdown(remaining: number, format: Intl.NumberFormat, onTap: () => void) {
  const reading = countdownReading(remaining);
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
  const { dateFormat, allDayFormat, countFormat } = useMemo(() => ({
    dateFormat: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone }),
    allDayFormat: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }),
    countFormat: new Intl.NumberFormat(locale),
  }), [locale, timeZone]);
  const { agenda, calendars, upcoming } = data ?? {};
  const entries = useMemo(() => {
    if (upcoming?.status !== 'ready') return [];
    const preferences = new Map(calendars?.map((calendar) => [calendar.id, calendarPreference(calendar, settings)]));
    return upcoming.events.filter((event) => {
      const preference = preferences.get(event.calendar);
      return preference ? countdownCalendarMode(preference, event.dedicated) !== 'off' : event.dedicated;
    })
      .map((event) => ({ event, ...countdownWindow(event.startsAt, timeZone, event.eventType) }));
  }, [upcoming, calendars, settings, timeZone]);
  const limit = size === 'small' || size === 'medium' ? 1 : upcomingEventLimit;
  const now = useCountdownTime(entries, limit, data?.clock);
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
            const celebration = now >= deadline && event.eventType ? countdownCelebrations[event.eventType] : undefined;
            const Icon = celebration?.Icon;
            return (
              <li key={event.id} className={index === 0 ? 'countdown-featured' : undefined}
                data-countdown-theme={celebration?.theme}>
                <div className="countdown-title">
                  <b title={event.title}>{event.title}</b>
                  {!showDates && !celebration && event.eventType && event.eventType !== event.title ? <small>{event.eventType}</small> : null}
                  {showDates && (
                    <time dateTime={event.startsAt}>
                      {(event.startsAt.length === 10 ? allDayFormat : dateFormat).format(new Date(event.startsAt))}
                    </time>
                  )}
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
                </> : renderCountdown(deadline - now, countFormat, toggleDates)}
                {index === 0 && <CountdownPet eventType={event.eventType} timeZone={timeZone} sampleTime={data?.clock} />}
              </li>
            );
          })}
        </ul>
      ) : <div className="countdown-empty"><p>{message}</p><CountdownPet timeZone={preferences.timeZone} sampleTime={data?.clock} /></div>}
      {events.length > 0 && (
        <Button className="ui-module-trigger countdown-trigger" variant="quiet"
          aria-label={showDates ? 'Hide countdown event dates' : 'Show countdown event dates'}
          aria-expanded={showDates} aria-controls={eventListId} onClick={toggleDates} />
      )}
    </Panel>
  );
}

export function DashboardModuleView({ id, size, preferences, data, moduleSettings, onOpenPhotos, onOpenHome, homeControls, onOpenWeather, onOpenCalendar, onOpenSonos, sonosControls, sonosFavorites }: {
  id: ModuleId;
  size: ModuleSize;
  onOpenPhotos?: () => void;
  onOpenHome?: () => void;
  homeControls?: HomeControls;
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
    case 'home': return <HomeCard preferences={preferences} snapshot={data?.home} settings={moduleSettings?.home}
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
