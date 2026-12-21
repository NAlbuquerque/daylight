import { DaylightBriefing } from './DaylightBriefing';
import { useDaylightBriefing } from '../agent/useDaylightBriefing';
import type { BriefingSources } from '../agent/briefing';
import { formatGreeting } from '../lib/format';
import { useCountdownEntries } from '../modules/countdown/useCountdownEntries';
import type { TravelEstimate } from '../modules/today/travel';
import { visibleTodayEvents, type CalendarSnapshot } from '../modules/today/events';
import { defaultTodaySettings, type TodaySettings } from '../modules/today/settings';
import type { WeatherData } from '../modules/weather/forecast';
import type { SonosState } from '../modules/sonos/types';
import { Car, ChevronUp, Heart, Music2, PartyPopper, TriangleAlert, Umbrella, Timer } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useClockTime } from '../lib/useClockTime';
import { Button } from '../ui/Controls';
import type { CountdownEventType } from '../modules/countdown/eventTypes';
import './dashboard-pet.css';

const hats = {
  Birthday: 'party',
  Christmas: 'santa',
  'New Year’s': 'top',
  Halloween: 'witch',
  'Valentine’s Day': 'heart',
} satisfies Record<CountdownEventType, string>;

interface PetProps extends Pick<BriefingSources, 'preferences' | 'meals'> {
  prepareBriefing?: boolean;
  onOpenWeather?: () => void;
  onOpenCalendar?: () => void;
  calendar?: CalendarSnapshot;
  travel?: TravelEstimate | null;
  countdown?: CalendarSnapshot;
  weather?: WeatherData;
  sonos?: SonosState;
  settings?: TodaySettings;
}

export function DashboardPet({ calendar, travel, countdown, weather, sonos, settings = defaultTodaySettings, preferences, meals,
  prepareBriefing, onOpenWeather, onOpenCalendar }: PetProps) {
  const { timeZone } = preferences;
  const [bubble, setBubble] = useState<HTMLButtonElement | null>(null);
  const time = useClockTime();
  const now = time.getTime();
  const upcoming = countdown?.upcoming;
  const entries = useCountdownEntries(upcoming, countdown?.calendars, settings, timeZone);
  const events = useMemo(() => !countdown?.refreshFailed && upcoming?.status === 'ready' && !upcoming.stale
    ? entries.filter(entry => entry.expiresAt > now) : [], [countdown?.refreshFailed, upcoming, entries, now]);
  const briefing = useDaylightBriefing(time, { preferences, settings, weather, calendar, meals, countdowns: events }, !!prepareBriefing);
  const eventType = events[0]?.event.eventType;
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(time));
  const mood = hour >= 22 || hour < 7 ? 'sleeping' : hour === 21 ? 'sleepy' : 'awake';

  function activity() {
    const alerts = weather?.alertsUnavailable ? [] : weather?.alerts?.filter(alert => alert.endsAt === undefined || alert.endsAt > now);
    const alert = alerts?.find(item => item.severity === 'Extreme') ?? alerts?.find(item => item.severity === 'Severe') ?? alerts?.[0];
    if (alert) return { Icon: TriangleAlert, message: alert.event };

    if (travel && settings.showTravelEstimates !== false && Date.parse(travel.leaveBy) <= now
      && calendar?.data.status === 'ready' && !calendar.refreshFailed) {
      const schedule = calendar.data;
      const departure = visibleTodayEvents(schedule.events, settings, calendar.calendars).find(event =>
        event.id === travel.eventId && !schedule.unavailable?.includes(event.calendar) && Date.parse(event.startsAt) > now);
      if (departure) return { Icon: Car, message: `Leave now · ${departure.title}` };
    }

    const soon = events.find(({ deadline }) => deadline > now && deadline - now <= 3_600_000);
    if (soon) return { Icon: Timer, message: `Coming up · ${soon.event.title}` };
    const celebration = events.find(({ deadline }) => deadline <= now);
    if (celebration) return { Icon: PartyPopper, message: celebration.event.title };
    if (mood !== 'awake') return { Icon: null, message: 'Good night' };
    if (weather?.status === 'ready' && !weather.forecastStale && ['rain', 'storm'].includes(weather.condition)) {
      return { Icon: Umbrella, message: 'Bring an umbrella' };
    }
    if (sonos?.status === 'ready' && sonos.transport === 'PLAYING' && !sonos.muted) {
      return { Icon: Music2, message: sonos.title || 'Music is playing' };
    }
    return { Icon: null, message: briefing.summary ? 'Today’s briefing' : formatGreeting(time, timeZone) };
  }

  const { Icon, message } = activity();
  const hat = eventType ? hats[eventType] : undefined;
  const pet = useRef<HTMLSpanElement>(null);
  const jumpAnimation = useRef<Animation | null>(null);
  useEffect(() => () => jumpAnimation.current?.cancel(), []);

  function jump() {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    jumpAnimation.current?.cancel();
    jumpAnimation.current = pet.current?.animate?.([
      { transform: 'translateY(0) scale(1)' },
      { transform: 'translateY(1px) scale(1.08, .88)', offset: 0.17 },
      { transform: 'translateY(-13px) scale(.94, 1.06)', offset: 0.52 },
      { transform: 'translateY(0) scale(1.04, .94)', offset: 0.83 },
      { transform: 'translateY(0) scale(1)' },
    ], { duration: 420, easing: 'cubic-bezier(.3,.65,.35,1)' }) ?? null;
  }

  return (
    <div className="dashboard-companion">
      <Button className="dashboard-pet-message" aria-label={message + '. Open today’s briefing'} aria-haspopup="dialog"
        aria-expanded={!!bubble} onClick={event => setBubble(event.currentTarget)}>
        {Icon && <Icon size={19} aria-hidden="true" />}
        <span title={message}>{message}</span>
        <ChevronUp size={18} aria-hidden="true" />
      </Button>
      {bubble && <DaylightBriefing {...briefing} bubble={bubble} onClose={() => setBubble(null)}
        onOpenWeather={weather ? onOpenWeather : undefined} onOpenCalendar={calendar ? onOpenCalendar : undefined} />}
      <Button variant="quiet" className="dashboard-pet-button" aria-label="Make the dashboard pet jump" onClick={jump}>
        <span ref={pet} className="dashboard-pet" data-hat={hat} data-mood={mood}
          data-music={Icon === Music2} aria-hidden="true">
          <span className="dashboard-pet-body"><i className="dashboard-pet-smile" /></span>
          {hat === 'heart' ? <Heart className="dashboard-pet-heart" fill="currentColor" strokeWidth={0} /> : null}
          {hat && hat !== 'heart' ? <i className="dashboard-pet-hat"><i /></i> : null}
          {mood === 'sleeping' && <span className="dashboard-pet-zzz"><span>z</span><span>z</span><span>Z</span></span>}
        </span>
      </Button>
    </div>
  );
}
