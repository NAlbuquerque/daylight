import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Temporal } from 'temporal-polyfill';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatTime } from '../../lib/format';
import { useClockTime } from '../../lib/useClockTime';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { calendarPreference, type TodayEvent } from '../today/events';
import type { TodaySettings } from '../today/settings';
import { useCalendarSnapshot } from '../today/useCalendar';
import { eventsByDay } from './eventsByDay';
import './calendar.css';

export function CalendarApp({ active, preferences, settings }: {
  active: boolean;
  preferences: RegionalPreferences;
  settings: TodaySettings;
}) {
  const { timeZone, locale } = preferences;
  const time = useClockTime();
  const today = Temporal.Instant.fromEpochMilliseconds(time.getTime()).toZonedDateTimeISO(timeZone).toPlainDate();
  const [view, setView] = useState<'week' | 'month'>('week');
  const [selection, setSelection] = useState<string>();
  const [hidden, setHidden] = useState<string[]>([]);
  const selected = selection ? Temporal.PlainDate.from(selection) : today;
  const month = selected.with({ day: 1 });
  const week = view === 'week';
  const first = week ? selected : month;
  const end = week ? first.add({ days: 7 }) : first.add({ months: 1 });
  const query = new URLSearchParams(week
    ? { timeZone, weekOf: first.toString() }
    : { timeZone, month: month.toString().slice(0, 7) }).toString();
  const value = useCalendarSnapshot(query, active);
  const { data, calendars = [] } = value ?? {};
  const enabled = calendars.filter((calendar) => calendarPreference(calendar, settings).enabled);
  const visible = enabled.filter(({ id }) => !hidden.includes(id));
  const colors = new Map(visible.map((calendar) => [calendar.id, calendarPreference(calendar, settings).color]));
  const days = data?.status === 'ready' ? eventsByDay(first, end, timeZone, data.events, visible) : undefined;
  const partial = data?.status === 'ready' && visible.some(({ id }) => data.unavailable?.includes(id));
  const dayLabel = (date: typeof today) => date.toLocaleString(locale, { weekday: 'long', month: 'long', day: 'numeric' });
  const shortDate = (date: typeof today) => date.toLocaleString(locale, { month: 'short', day: 'numeric' });
  const period = week ? `${shortDate(first)} – ${shortDate(end.subtract({ days: 1 }))}`
    : month.toLocaleString(locale, { month: 'long', year: 'numeric' });
  const available = data?.status === 'ready' && visible.length > 0;
  const message = !data ? 'Loading calendar…'
    : data.status === 'demo' ? 'Connect a calendar to see your events.'
      : data.status === 'wall-only' ? 'Calendar events are available on the wall device.'
        : data.status !== 'ready' ? 'Calendar unavailable.'
          : !visible.length ? 'No calendars selected.'
            : partial ? 'Schedule may be incomplete.' : 'No events scheduled.';

  function navigate(direction: number) {
    setSelection(selected.add(week ? { days: direction * 7 } : { months: direction }).toString());
  }

  function agenda(day: typeof today, entries: readonly TodayEvent[]) {
    return entries.length ? <ol>
      {entries.map((event) => {
        const calendar = calendars.find(({ id }) => id === event.calendar);
        return (
          <li key={event.id} style={{ borderInlineStartColor: colors.get(event.calendar) }}>
            <time dateTime={event.startsAt}>{event.allDay ? 'All day'
              : Temporal.Instant.from(event.startsAt).toZonedDateTimeISO(timeZone).toPlainDate().equals(day)
                ? formatTime(new Date(event.startsAt), preferences) : 'Continues'}</time>
            <div><strong>{event.title}</strong><small>{calendar?.label}</small>
              {settings.showLocations && event.location && <small>{event.location}</small>}
            </div>
          </li>
        );
      })}
    </ol> : <p>{message}</p>;
  }

  return (
    <section className="calendar-app" aria-labelledby="calendar-heading">
      <header className="calendar-nav">
        <h1 id="calendar-heading">Calendar</h1>
        <div className="calendar-nav-actions" role="group" aria-label="Calendar view">
          <Button variant="quiet" aria-pressed={week} onClick={() => setView('week')}>Week</Button>
          <Button variant="quiet" aria-pressed={!week} onClick={() => setView('month')}>Month</Button>
        </div>
      </header>
      <Panel className="calendar-month">
        <div className="calendar-nav">
          <h2 aria-live="polite">{period}</h2>
          <div className="calendar-nav-actions">
            <Button aria-label={week ? 'Previous week' : 'Previous month'} onClick={() => navigate(-1)}>
              <ChevronLeft size={20} aria-hidden="true" />
            </Button>
            <Button onClick={() => setSelection(undefined)}>Today</Button>
            <Button aria-label={week ? 'Next week' : 'Next month'} onClick={() => navigate(1)}>
              <ChevronRight size={20} aria-hidden="true" />
            </Button>
          </div>
        </div>
        {enabled.length > 0 && <div className="calendar-filters" role="group" aria-label="Visible calendars">
          {enabled.map((calendar) => (
            <Button key={calendar.id} variant="quiet" aria-pressed={!hidden.includes(calendar.id)}
              onClick={() => setHidden((ids) => ids.includes(calendar.id) ? ids.filter((id) => id !== calendar.id) : [...ids, calendar.id])}>
              <span className="calendar-dot" style={{ background: calendarPreference(calendar, settings).color }} aria-hidden="true" />
              {calendar.label}
            </Button>
          ))}
        </div>}
        {!week && <div className="calendar-grid" aria-label="Days of the month">
          {Array.from({ length: 7 }, (_, index) => (
            <span className="calendar-weekday" key={index}>{Temporal.PlainDate.from('2026-01-04')
              .add({ days: index }).toLocaleString(locale, { weekday: 'short' })}</span>
          ))}
          {Array.from({ length: month.dayOfWeek % 7 }, (_, index) => <span aria-hidden="true" key={`blank-${index}`} />)}
          {Array.from({ length: month.daysInMonth }, (_, index) => {
            const day = month.add({ days: index });
            const items = days?.get(day.toString()) ?? [];
            const calendarIds = [...new Set(items.map(({ calendar }) => calendar))];
            return (
              <Button key={day.toString()} variant="quiet" aria-pressed={day.equals(selected)}
                aria-current={day.equals(today) ? 'date' : undefined}
                aria-label={`${dayLabel(day)}${items.length ? `, ${items.length} ${items.length === 1 ? 'event' : 'events'}` : ''}`}
                onClick={() => setSelection(day.toString())}>
                {day.day}
                {items.length > 0 && <span className="calendar-day-dots" aria-hidden="true">
                  {calendarIds.slice(0, 3).map((id) => <span className="calendar-dot" key={id} style={{ background: colors.get(id) }} />)}
                  {items.length > 3 && <small>{items.length}</small>}
                </span>}
              </Button>
            );
          })}
        </div>}
      </Panel>
      {partial && <p className="calendar-status" role="status">Some calendars are unavailable.</p>}
      {week ? (available ? <div className="calendar-week">
        {Array.from({ length: 7 }, (_, index) => {
          const day = first.add({ days: index });
          const entries = days?.get(day.toString()) ?? [];
          const isToday = day.equals(today);
          return <Panel as="section" className="calendar-agenda calendar-week-day" key={day.toString()} aria-label={dayLabel(day)}>
            <h2 aria-current={isToday ? 'date' : undefined}>
              <span>{isToday ? 'Today' : day.toLocaleString(locale, { weekday: 'long' })}</span>
              <strong>{shortDate(day)}</strong>
            </h2>
            {agenda(day, entries)}
          </Panel>;
        })}
      </div> : <Panel className="calendar-agenda"><p role="status">{message}</p></Panel>) : (
        <Panel as="section" className="calendar-agenda" aria-labelledby="calendar-day-heading">
          <h2 id="calendar-day-heading">{dayLabel(selected)}</h2>
          {agenda(selected, days?.get(selected.toString()) ?? [])}
        </Panel>
      )}
    </section>
  );
}
