import { FamilyFaces } from '../today/FamilyFaces';
import { Skeleton } from '../../ui/Skeleton';
import { ChevronLeft, ChevronRight, Clock3, ListFilter, MapPin } from 'lucide-react';
import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Temporal } from 'temporal-polyfill';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatTime } from '../../lib/format';
import { useClockTime } from '../../lib/useClockTime';
import { Button, DialogCloseButton, Input } from '../../ui/Controls';
import { DialogPanel, Panel } from '../../ui/Panel';
import { calendarPreference, type CalendarSnapshot, type TodayEvent } from '../today/events';
import type { TodaySettings } from '../today/settings';
import { useCalendarCache } from '../today/useCalendar';
import type { DailyForecast, WeatherData } from '../weather/forecast';
import { CalendarDayWeather, CalendarEventButton, CalendarTimeline } from './CalendarTimeline';
import { calendarDays } from './calendarDays';
import { calendarEventKey, eventTime } from './timeline';
import './calendar.css';

const banners = import.meta.glob<string>('./banners/*.webp', { eager: true, import: 'default', query: '?url' });
const dayCounts = [3, 5, 7] as const;
const monthEventLimit = 4;
type DayCount = (typeof dayCounts)[number];
const viewPreference = 'daylight.calendar.days';

function savedDayCount(): DayCount {
  try {
    const value = Number(localStorage.getItem(viewPreference));
    return dayCounts.find((count) => count === value) ?? 3;
  } catch {
    return 3;
  }
}

function eventDateLabel(event: TodayEvent, preferences: RegionalPreferences) {
  const { locale, timeZone } = preferences;
  const localDate = (value: string) => Temporal.Instant.from(value).toZonedDateTimeISO(timeZone).toPlainDate();
  const start = event.allDay ? Temporal.PlainDate.from(event.startsAt) : localDate(event.startsAt);
  const last = event.endsAt
    ? event.allDay ? Temporal.PlainDate.from(event.endsAt).subtract({ days: 1 }) : localDate(event.endsAt)
    : start;
  const label = (date: Temporal.PlainDate) => date.toLocaleString(locale, { weekday: 'long', month: 'long', day: 'numeric' });
  return Temporal.PlainDate.compare(last, start) > 0 ? `${label(start)} – ${label(last)}` : label(start);
}

export const CalendarApp = memo(function CalendarApp({ agenda, active, preferences, settings, weather, persistView = true }: {
  agenda?: CalendarSnapshot;
  active: boolean;
  preferences: RegionalPreferences;
  settings: TodaySettings;
  weather?: WeatherData;
  persistView?: boolean;
}) {
  const { timeZone, locale } = preferences;
  const time = useClockTime();
  const now = Temporal.Instant.fromEpochMilliseconds(time.getTime()).toZonedDateTimeISO(timeZone);
  const today = now.toPlainDate();
  const forecast = new Map<string, DailyForecast>();
  if (weather?.status === 'ready' && !weather.forecastStale) {
    for (const day of weather.week ?? []) {
      if (day.date && day.date >= today.toString()) forecast.set(day.date, day);
    }
  }
  const [dayCount, setDayCount] = useState(() => persistView ? savedDayCount() : 3);
  const [monthView, setMonthView] = useState(false);
  const [selection, setSelection] = useState<string>();
  const [hidden, setHidden] = useState<string[]>([]);
  const [details, setDetails] = useState<readonly TodayEvent[]>();
  const heading = useRef<HTMLHeadingElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const target = dialog.current;
    if (details && target && !target.open) target.showModal();
  }, [details]);

  const selected = selection ? Temporal.PlainDate.from(selection) : today;
  const month = selected.with({ day: 1 });
  const banner = settings.headerTheme === 'none' ? undefined : banners[`./banners/americana-${month.month}.webp`];
  const first = monthView ? month : selected;
  const end = monthView ? first.add({ months: 1 }) : first.add({ days: dayCount });
  const daysQuery = new URLSearchParams({ timeZone, weekOf: selected.toString() }).toString();
  const monthQuery = new URLSearchParams({ timeZone, month: month.toString().slice(0, 7) }).toString();
  const query = monthView ? monthQuery : daysQuery;
  const cache = useCalendarCache(query, active);
  const value = cache?.entries.get(query);
  const data = value?.data;
  const loading = !data || data.status === 'loading';
  const calendars = cache?.calendars ?? agenda?.calendars ?? [];
  const enabled = calendars.flatMap((calendar) => {
    const preference = calendarPreference(calendar, settings);
    return preference.enabled ? [{ ...calendar, color: preference.color }] : [];
  });
  const visible = enabled.filter(({ id }) => !hidden.includes(id));
  const calendarLabels = new Map(enabled.map((calendar) => [calendar.id, calendar]));
  const { days, pending, partial, stale: cachedStale } = calendarDays(first, end, timeZone, visible, cache?.entries, agenda, data?.status);
  const stale = cachedStale || value?.refreshFailed;
  const dayLabel = (date: Temporal.PlainDate) => date.toLocaleString(locale, { weekday: 'long', month: 'long', day: 'numeric' });
  const monthLabel = month.toLocaleString(locale, { month: 'long', year: 'numeric' });
  const message = loading ? undefined
    : data.status === 'demo' ? 'Connect a calendar to see your events.'
      : data.status === 'wall-only' ? 'Calendar events are available on the wall device.'
        : data.status !== 'ready' ? stale ? undefined : 'Calendar unavailable.'
          : !visible.length ? 'No calendars selected.'
            : !days.size && !partial && !stale ? 'No events scheduled.' : undefined;
  const detail = details?.length === 1 ? details[0] : undefined;
  const detailCalendar = detail && calendarLabels.get(detail.calendar);

  function navigate(direction: number) {
    setSelection(selected.add(monthView ? { months: direction } : { days: direction * dayCount }).toString());
  }

  function showDays(count: DayCount) {
    setDayCount(count);
    setMonthView(false);
    if (persistView) {
      try { localStorage.setItem(viewPreference, String(count)); } catch { /* The view still works without storage. */ }
    }
  }

  function showDate(date: Temporal.PlainDate) {
    setSelection(date.toString());
    setMonthView(false);
    heading.current?.focus();
  }

  return (
    <section className="calendar-app" aria-labelledby="calendar-heading">
      <header className="calendar-header" data-wall-bleed={banner ? 'top' : undefined} data-theme={settings.headerTheme ?? 'americana'}
        style={banner ? { backgroundImage: `url("${banner}")` } : undefined}>
        <div className="calendar-heading">
          <h1 id="calendar-heading" tabIndex={-1} ref={heading} aria-live="polite">{monthLabel}</h1>
          <time className="calendar-clock" data-wall-clock-redundant="" dateTime={time.toISOString()}><Clock3 aria-hidden="true" />{formatTime(time, preferences)}</time>
        </div>
      </header>
      <div className="calendar-toolbar">
        <div className="calendar-views" role="group" aria-label="Calendar view">
          {dayCounts.map((count) => (
            <Button key={count} variant="quiet" aria-pressed={!monthView && dayCount === count} onClick={() => showDays(count)}>{count} Days</Button>
          ))}
          <Button variant="quiet" aria-pressed={monthView} onClick={() => setMonthView(true)}>Month</Button>
        </div>
        <div className="calendar-toolbar-actions">
          <div className="calendar-navigation" role="group" aria-label="Calendar navigation">
            <Button variant="quiet" shape="circle" aria-label={monthView ? 'Previous month' : `Previous ${dayCount} days`} onClick={() => navigate(-1)}>
              <ChevronLeft size={20} aria-hidden="true" />
            </Button>
            <Button variant="quiet" onClick={() => setSelection(undefined)}>Today</Button>
            <Button variant="quiet" shape="circle" aria-label={monthView ? 'Next month' : `Next ${dayCount} days`} onClick={() => navigate(1)}>
              <ChevronRight size={20} aria-hidden="true" />
            </Button>
          </div>
          {enabled.length > 0 && <details className="calendar-filters" onKeyDown={(event) => {
            if (event.key !== 'Escape' || !event.currentTarget.open) return;
            event.preventDefault();
            event.currentTarget.open = false;
            event.currentTarget.querySelector('summary')?.focus();
          }} onBlur={(event) => {
            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }}>
            <summary aria-label="Calendars" title="Calendars">
              <ListFilter size={20} aria-hidden="true" />
            </summary>
            <Panel className="calendar-filter-list" role="group" aria-label="Visible calendars">
              {enabled.map(({ id, label, color }) => (
                <label key={id} style={{ '--calendar-color': color } as CSSProperties}>
                  <span className="calendar-dot" aria-hidden="true" />
                  <span>{label}</span>
                  <Input type="checkbox" checked={!hidden.includes(id)} onChange={() =>
                    setHidden((ids) => ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id])} />
                </label>
              ))}
            </Panel>
          </details>}
        </div>
      </div>
      {stale && <p className="calendar-status" role="status">Calendar could not refresh. Showing the last available events.</p>}
      {partial && <p className="calendar-status" role="status">Some calendars are unavailable.</p>}
      {message && <p className="calendar-status" role="status">{message}</p>}

      <div className="calendar-rows" aria-busy={loading && !!pending.size} tabIndex={0} role="region" aria-label="Calendar rows">
        {monthView ? <>
          <div className="calendar-month-head">
            {Array.from({ length: 7 }, (_, index) => (
              <span className="calendar-weekday" key={index}>{Temporal.PlainDate.from('2026-01-04')
                .add({ days: index }).toLocaleString(locale, { weekday: 'short' })}</span>
            ))}
          </div>
          <div className="calendar-month" aria-label="Days of the month">
            {Array.from({ length: month.dayOfWeek % 7 }, (_, index) => <span className="calendar-month-blank" aria-hidden="true" key={`blank-${index}`} />)}
            {Array.from({ length: month.daysInMonth }, (_, index) => {
              const day = month.add({ days: index });
              const items = [...(days.get(day.toString()) ?? [])].sort((left, right) =>
                Number(!!right.allDay) - Number(!!left.allDay) || left.startsAt.localeCompare(right.startsAt));
              const more = items.length - monthEventLimit;
              return (
                <div className="calendar-month-day" key={day.toString()} role="group" aria-label={dayLabel(day)} data-today={day.equals(today)}>
                  <div className="calendar-month-day-heading">
                    <Button className="calendar-month-date" variant="quiet" aria-current={day.equals(today) ? 'date' : undefined}
                      aria-label={`${dayLabel(day)}${items.length ? `, ${items.length} ${items.length === 1 ? 'event' : 'events'}` : ''}`}
                      onClick={() => showDate(day)}>{day.toLocaleString(locale, { day: 'numeric' })}</Button>
                    <CalendarDayWeather forecast={forecast.get(day.toString())} preferences={preferences} />
                  </div>
                  {loading && pending.has(day.toString()) && <Skeleton rows={1} />}
                  {items.slice(0, monthEventLimit).map((event) => (
                    <CalendarEventButton key={calendarEventKey(event)} event={event} calendars={calendarLabels}
                      preferences={preferences} onDetails={setDetails} compact />
                  ))}
                  {more > 0 && <Button className="calendar-month-more" variant="quiet" aria-label={`See all ${items.length} events on ${dayLabel(day)}`}
                    onClick={() => showDate(day)}>+{more} more</Button>}
                </div>
              );
            })}
            {Array.from({ length: (7 - ((month.dayOfWeek % 7 + month.daysInMonth) % 7)) % 7 }, (_, index) => (
              <span className="calendar-month-blank" aria-hidden="true" key={`tail-${index}`} />
            ))}
          </div>
        </> : <CalendarTimeline dates={Array.from({ length: dayCount }, (_, index) => first.add({ days: index }))}
          days={days} pending={pending} loading={loading}
          showEmpty={!partial && !stale && data?.status === 'ready' && !!visible.length}
          forecast={forecast} now={now} preferences={preferences} calendars={calendarLabels} onDetails={setDetails} />}
      </div>

      <DialogPanel ref={dialog} className="calendar-detail" aria-labelledby="calendar-detail-heading" onClose={() => setDetails(undefined)}>
        <header>
          <span className="calendar-detail-source" style={{ '--calendar-color': detailCalendar?.color } as CSSProperties}>
            {detailCalendar && <><span className="calendar-dot" aria-hidden="true" />{detailCalendar.label}</>}
          </span>
          <form method="dialog"><DialogCloseButton /></form>
        </header>
        <h2 id="calendar-detail-heading">{detail ? detail.title : 'Overlapping events'}</h2>
        {detail ? <>
          <FamilyFaces people={detail.family} expanded />
          <p>{eventDateLabel(detail, preferences)}</p>
          <p>{eventTime(detail, preferences)}</p>
          {settings.showLocations && detail.location && <p className="calendar-detail-location"><MapPin size={17} aria-hidden="true" />{detail.location}</p>}
        </> : <div className="calendar-detail-list">
          {details?.map((event) => <CalendarEventButton key={calendarEventKey(event)} event={event}
            calendars={calendarLabels} preferences={preferences} onDetails={setDetails} />)}
        </div>}
      </DialogPanel>
    </section>
  );
});
