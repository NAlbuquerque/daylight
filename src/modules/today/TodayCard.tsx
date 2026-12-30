import { FamilyFaces } from '../today/FamilyFaces';
import { Skeleton } from '../../ui/Skeleton';
import type { RegionalPreferences } from '../../domain/dashboard';
import { useLayoutEffect, useRef } from 'react';
import { useClockTime } from '../../lib/useClockTime';
import { agendaLookAhead } from './lookAhead';
import { formatTime } from '../../lib/format';
import { Panel } from '../../ui/Panel';
import { Button } from '../../ui/Controls';
import { calendarPreference, sampleCalendars, visibleTodayEvents, type CalendarInfo, type TodayData, type TodayEvent, type WeekAhead } from './events';
import type { TravelEstimate } from './travel';
import type { TodaySettings } from './settings';

function fitAgenda(content: HTMLDivElement) {
  const panel = content.parentElement!;
  if (!panel.clientHeight) return;
  const rows = [...content.querySelectorAll<HTMLLIElement>('[data-agenda-row]')];
  const optional = [...content.querySelectorAll<HTMLElement>('[data-agenda-optional]')];
  const more = content.querySelector<HTMLParagraphElement>('.agenda-more')!;
  const style = getComputedStyle(panel);
  const budget = panel.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  function showRows(visible: number) {
    rows.forEach((row, index) => { row.hidden = index >= visible; });
    for (const section of optional) {
      section.hidden = !section.querySelector('[data-agenda-row]:not([hidden])');
    }
    const hidden = rows.length - visible;
    more.hidden = hidden === 0;
    more.textContent = hidden ? `… ${hidden} more ${hidden === 1 ? 'event' : 'events'}` : '';
  }
  const nextSchoolDay = content.querySelector<HTMLElement>('.agenda-school > div:nth-child(2)');
  if (nextSchoolDay) nextSchoolDay.hidden = false;
  showRows(rows.length);
  if (content.offsetHeight <= budget) return;

  // Find the longest prefix that fits, including the overflow line.
  if (nextSchoolDay && rows.length) {
    showRows(1);
    if (content.offsetHeight > budget) {
      nextSchoolDay.hidden = true;
      showRows(rows.length);
      if (content.offsetHeight <= budget) return;
    }
  }
  let low = 0;
  let high = rows.length;
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    showRows(middle);
    if (content.offsetHeight <= budget) low = middle;
    else high = middle;
  }
  showRows(low);
}

export function TodayCard({ preferences, data, refreshFailed, settings, calendars = sampleCalendars, travel, previewTime, week, fillUpcoming, onOpen }: {
  preferences: RegionalPreferences;
  data: TodayData;
  refreshFailed?: boolean;
  calendars?: readonly CalendarInfo[];
  settings: TodaySettings;
  travel?: TravelEstimate | null;
  previewTime?: Date;
  week?: WeekAhead;
  fillUpcoming?: boolean;
  onOpen?: () => void;
}) {
  const clock = useClockTime(previewTime);
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = content.current!;
    const fit = () => fitAgenda(element);
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    observer.observe(element.parentElement!);
    return () => observer.disconnect();
  });
  const now = clock.getTime();
  const events = data.status === 'ready' ? visibleTodayEvents(data.events, settings, calendars) : [];
  const enabled = calendars.filter((calendar) => calendarPreference(calendar, settings).enabled);
  const partial = data.status === 'ready' && enabled.some(({ id }) => data.unavailable?.includes(id));
  const lookAhead = agendaLookAhead(clock, preferences.timeZone, data, week, settings, calendars, fillUpcoming);
  const school = lookAhead?.school;
  const evening = lookAhead?.evening && enabled.length > 0;
  const todayEvents = evening ? lookAhead.tonight : events;
  const tomorrowFirst = evening && !todayEvents.length;
  const dayFormat = { weekday: 'short', month: 'short', day: 'numeric' } as const;
  const upcomingDay = new Intl.DateTimeFormat(preferences.locale, { ...dayFormat, timeZone: 'UTC' });
  const todayLabel = new Intl.DateTimeFormat(preferences.locale, { ...dayFormat, timeZone: preferences.timeZone }).format(clock);
  const tomorrowLabel = lookAhead ? upcomingDay.format(new Date(lookAhead.tomorrowDate)) : undefined;
  const messages = {
    ready: !enabled.length ? school ? '' : 'No calendars selected.' : partial ? 'Schedule unavailable.' : 'No events today.',
    offline: 'Schedule unavailable.',
    'wall-only': 'Schedule available on the wall display.',
    demo: 'No events today.',
  };
  function renderEvents(entries: readonly TodayEvent[]) {
    return renderDatedEvents(entries.map((event) => ({ event })));
  }

  function renderDatedEvents(entries: readonly { event: TodayEvent; day?: string }[]) {
    return (
        <ol>
          {entries.map(({ event, day }) => {
            const calendar = calendars.find(({ id }) => id === event.calendar)!;
            return (
              <li key={event.id} data-agenda-row>
                <div className="agenda-event-when">
                  {day ? <time dateTime={day}>{upcomingDay.format(new Date(day))}</time> : null}
                  <time dateTime={event.startsAt}>{event.allDay ? 'All day' : formatTime(new Date(event.startsAt), preferences)}</time>
                </div>
                <i style={{ backgroundColor: calendarPreference(calendar, settings).color }} title={calendar.label} aria-hidden="true" />
                <div>
                  <b><FamilyFaces people={event.family} />{event.title}</b>
                  {event.detail ? <small>{event.detail}</small> : null}
                  {settings.showLocations && event.location ? <small>{event.location}</small> : null}
                  {settings.showTravelEstimates !== false && travel?.eventId === event.id ? (
                    <div className="agenda-travel">
                      <b>{Date.parse(travel.leaveBy) <= now ? 'Leave now' : `Leave by ${formatTime(new Date(travel.leaveBy), preferences)}`}</b>
                      <small>{travel.minutes} min drive{travel.trafficMinutes ? ` · +${travel.trafficMinutes} min with traffic` : ''}</small>
                      <small>Arrive around {formatTime(new Date(now + travel.minutes * 60_000), preferences)} if leaving now</small>
                      <small className="agenda-travel-attribution" translate="no">Google Maps</small>
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
    );
  }

  return (
    <Panel as="article" className="module agenda" aria-label="Calendar" onClick={onOpen}>
      <div className="agenda-tile-content" ref={content}>
      <header>
        <h2>{tomorrowFirst ? 'Tomorrow' : 'Today'} <span className="agenda-heading-date">· {tomorrowFirst ? tomorrowLabel : todayLabel}</span></h2>
        {refreshFailed ? <span>Schedule may be out of date</span> : partial || lookAhead?.partial ? <span>Some calendars unavailable</span>
          : todayEvents.length ? <span>{todayEvents.length === 1 ? '1 event' : `${todayEvents.length} events`}</span> : null}
      </header>
      {school && (school.days.length > 0 || school.stale) && (
        <div className="agenda-school" aria-label="School schedule" role="group">
          {school.days.map(({ date, label, early }) => (
            <div key={date} data-day={label}>
              <time dateTime={date}>{date === lookAhead?.tomorrowDate ? 'Tomorrow'
                : lookAhead && date < lookAhead.tomorrowDate ? 'Today' : upcomingDay.format(new Date(date))}</time>
              <strong>{label}</strong>
              {early && <span>Early dismissal</span>}
            </div>
          ))}
          {school.stale && <span>{school.days.length ? 'School schedule may be out of date' : 'School schedule unavailable'}</span>}
        </div>
      )}
      {data.status === 'loading' ? <Skeleton label="Loading schedule" /> : !tomorrowFirst && (todayEvents.length ? renderEvents(todayEvents) : <p>{messages[data.status]}</p>)}
      {lookAhead && (evening || lookAhead.tomorrow.length > 0) && (
        <section data-agenda-optional={!tomorrowFirst && lookAhead.tomorrow.length > 0 ? '' : undefined}>
          {!tomorrowFirst && <h3>Tomorrow <span className="agenda-heading-date">· {tomorrowLabel}</span></h3>}
          {lookAhead.tomorrow.length ? renderEvents(lookAhead.tomorrow)
            : <p>{lookAhead.partial ? 'Tomorrow’s schedule is incomplete.' : 'No events tomorrow.'}</p>}
        </section>
      )}
      {lookAhead && enabled.length > 0 && (lookAhead.count > 0 || lookAhead.partial) && (
        <section data-agenda-optional={fillUpcoming && lookAhead.preview.length ? '' : undefined}>
          <h3>Coming up <span className="agenda-week">· {lookAhead.partial && !lookAhead.count
            ? 'Count unavailable'
            : `${lookAhead.partial ? 'At least ' : ''}${lookAhead.count} ${lookAhead.count === 1 ? 'event' : 'events'}`}</span></h3>
          {lookAhead.preview.length > 0 && renderDatedEvents(lookAhead.preview)}
        </section>
      )}
      <p className="agenda-more" hidden />
      </div>
      {onOpen && (
        <Button className="ui-module-trigger agenda-open" variant="quiet" aria-label="Open Calendar" />
      )}
    </Panel>
  );
}
