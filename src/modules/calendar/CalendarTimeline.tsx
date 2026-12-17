import { FamilyFaces } from '../today/FamilyFaces';
import { Skeleton } from '../../ui/Skeleton';
import { Sun } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Temporal } from 'temporal-polyfill';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatTemperature, formatTime } from '../../lib/format';
import { Button } from '../../ui/Controls';
import type { CalendarInfo, TodayEvent } from '../today/events';
import { weatherConditions, type DailyForecast } from '../weather/forecast';
import { allDaySpans, calendarEventKey, eventTime, minuteOfDay, timedGroups, timelineHours } from './timeline';

export type CalendarLabels = ReadonlyMap<string, CalendarInfo>;

type TimelineProps = {
  pending: ReadonlySet<string>;
  loading: boolean;
  showEmpty: boolean;
  dates: readonly Temporal.PlainDate[];
  days: ReadonlyMap<string, readonly TodayEvent[]>;
  forecast: ReadonlyMap<string, DailyForecast>;
  now: Temporal.ZonedDateTime;
  preferences: RegionalPreferences;
  calendars: CalendarLabels;
  onDetails: (events: readonly TodayEvent[]) => void;
};

export function CalendarEventButton({ event, calendars, preferences, onDetails, style, compact, wrapTitle }: {
  event: TodayEvent; calendars: CalendarLabels; preferences: RegionalPreferences;
  onDetails: (events: readonly TodayEvent[]) => void;
  style?: CSSProperties;
  compact?: boolean;
  wrapTitle?: boolean;
}) {
  const calendar = calendars.get(event.calendar);
  const time = eventTime(event, preferences);
  return (
    <Button variant="quiet" className="calendar-event" style={{ '--calendar-color': calendar?.color, ...style } as CSSProperties} data-wrap={wrapTitle}
      aria-label={[event.title, time, calendar?.label, event.family?.map(person => person.name).join(', ')].filter(Boolean).join(', ')} title={event.title}
      onClick={() => onDetails([event])}>
      <strong><FamilyFaces people={event.family} />{event.title}</strong>
      {!compact && <>
        <small className="calendar-event-range">{time}</small>
        {!event.allDay && <small className="calendar-event-start" aria-hidden="true">{formatTime(new Date(event.startsAt), preferences)}</small>}
      </>}
    </Button>
  );
}

export function CalendarDayWeather({ forecast, preferences }: {
  forecast?: DailyForecast;
  preferences: RegionalPreferences;
}) {
  if (!forecast) return null;
  const { label, Icon } = weatherConditions[forecast.condition];
  const ForecastIcon = Icon ?? Sun;
  const high = formatTemperature(forecast.high, preferences);
  const low = forecast.low === undefined ? undefined : formatTemperature(forecast.low, preferences);
  const description = `${label}, high ${high}${preferences.temperatureUnit}${low ? `, low ${low}${preferences.temperatureUnit}` : ''}`;
  return <span className="calendar-day-weather" role="img" aria-label={description} title={description}>
    <ForecastIcon aria-hidden="true" />
    <span className="calendar-day-temperatures" aria-hidden="true"><b>{high}</b>{low && <span>{low}</span>}</span>
  </span>;
}

export function CalendarTimeline({ pending, loading, showEmpty, dates, days, forecast, now, preferences, calendars, onDetails }: TimelineProps) {
  const { locale, timeZone } = preferences;
  const today = now.toPlainDate();
  const lanes = dates.map((date) => ({ date, groups: timedGroups(days.get(date.toString()) ?? [], date, timeZone) }));
  const spans = allDaySpans(dates, days);
  const hours = timelineHours(lanes.flatMap(({ groups }) => groups));
  const hourTicks = Array.from({ length: hours.end - hours.start }, (_, index) => hours.start + index);
  const nowHour = minuteOfDay(now) / 60 - hours.start;
  const showNow = nowHour >= 0 && nowHour < hourTicks.length && dates.some((date) => date.equals(today));
  const dayLabel = (date: Temporal.PlainDate) => date.toLocaleString(locale, { weekday: 'long', month: 'long', day: 'numeric' });
  const position = (start: number, end: number) => ({ '--event-top': (start / 60) - hours.start, '--event-length': (end - start) / 60 });
  const clock = (hour: number) => {
    // An ordinary day provides every wall-clock label, even on a daylight-saving transition.
    return formatTime(new Date(Date.UTC(2000, 0, 1, hour)), { ...preferences, timeZone: 'UTC' });
  };

  return (
    <>
      <div className="calendar-timeline" data-dense={dates.length > 3}
        style={{ '--calendar-days': dates.length, '--calendar-hours': hourTicks.length, '--calendar-now': nowHour } as CSSProperties}>
        <div className="calendar-matrix calendar-timeline-head">
          <span aria-hidden="true" />
          {dates.map((date) => (
            <div className="calendar-day-heading" key={date.toString()} aria-label={dayLabel(date)} aria-current={date.equals(today) ? 'date' : undefined}>
              <div className="calendar-day-identity">
                <span className="calendar-date-number">{date.toLocaleString(locale, { day: 'numeric' })}</span>
                <span>{date.toLocaleString(locale, { weekday: 'short' })}</span>
                {date.equals(today) && <small>Today</small>}
              </div>
              <CalendarDayWeather forecast={forecast.get(date.toString())} preferences={preferences} />
            </div>
          ))}
        </div>
        {spans.length > 0 && <div className="calendar-matrix calendar-all-day" role="group" aria-label="All-day events">
          <span className="calendar-all-day-label" style={{ gridRow: `1 / span ${Math.max(...spans.map(({ row }) => row))}` }}>All day</span>
          {spans.map(({ event, start, end, row }) => (
            <CalendarEventButton key={calendarEventKey(event)} event={event} calendars={calendars} preferences={preferences}
              onDetails={onDetails} compact style={{ gridColumn: `${start + 2} / ${end + 2}`, gridRow: row }} />
          ))}
        </div>}
        <div className="calendar-matrix calendar-hours">
          <div className="calendar-time-axis" aria-hidden="true">
            {hourTicks.map((hour) => <span className="calendar-hour" key={hour}>{clock(hour)}</span>)}
            {showNow && <span className="calendar-now-label">{formatTime(new Date(now.epochMilliseconds), preferences)}</span>}
          </div>
          {lanes.map(({ date, groups }) => (
            <div className="calendar-lane" role="group" aria-label={dayLabel(date)} key={date.toString()} data-today={date.equals(today)}>
              {date.equals(today) && showNow && <span className="calendar-now-line" aria-hidden="true" />}
              {loading && pending.has(date.toString()) && <Skeleton />}
              {groups.map((group) => (
                <div key={group.start} className="calendar-event-group" data-overlap={group.columns > 1} data-crowded={group.columns > 2}
                  style={position(group.start, group.end) as CSSProperties}>
                  <div className="calendar-event-slots" style={{ '--event-columns': group.columns } as CSSProperties}>
                    {group.slots.map(({ event, start, end, column }) => (
                      <CalendarEventButton key={calendarEventKey(event)} event={event} calendars={calendars} preferences={preferences} onDetails={onDetails} wrapTitle={end - start >= 60}
                        style={{ '--event-top': (start - group.start) / 60, '--event-length': (end - start) / 60, '--event-column': column } as CSSProperties} />
                    ))}
                  </div>
                  {group.columns > 1 && <Button variant="soft" className="calendar-overlap-button"
                    onClick={() => onDetails(group.slots.map(({ event }) => event))}>{group.slots.length} events</Button>}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="calendar-timeline-agenda">
        {dates.map((date) => {
          const events = days.get(date.toString()) ?? [];
          return <section className="calendar-agenda-day" key={date.toString()} aria-label={dayLabel(date)}>
            <header>
              <h2 aria-current={date.equals(today) ? 'date' : undefined}>{dayLabel(date)}</h2>
              <CalendarDayWeather forecast={forecast.get(date.toString())} preferences={preferences} />
            </header>
            {events.length ? events.map((event) => <CalendarEventButton key={calendarEventKey(event)} event={event} calendars={calendars}
              preferences={preferences} onDetails={onDetails} />) : pending.has(date.toString())
              ? loading ? <Skeleton label="Loading events" /> : <p>Schedule unavailable.</p>
              : showEmpty && <p>No events scheduled.</p>}
          </section>;
        })}
      </div>
    </>
  );
}
