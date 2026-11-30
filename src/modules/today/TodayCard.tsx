import type { RegionalPreferences } from '../../domain/dashboard';
import { useClockTime } from '../../lib/useClockTime';
import { agendaLookAhead } from './lookAhead';
import { formatTime } from '../../lib/format';
import { Panel } from '../../ui/Panel';
import { calendarPreference, sampleCalendars, visibleTodayEvents, type CalendarInfo, type TodayData, type TodayEvent, type WeekAhead } from './events';
import type { TravelEstimate } from './travel';
import type { TodaySettings } from './settings';

export function TodayCard({ preferences, data, settings, calendars = sampleCalendars, travel, previewTime, week }: {
  preferences: RegionalPreferences;
  data: TodayData;
  calendars?: readonly CalendarInfo[];
  settings: TodaySettings;
  travel?: TravelEstimate | null;
  previewTime?: Date;
  week?: WeekAhead;
}) {
  const clock = useClockTime(previewTime);
  const now = clock.getTime();
  const events = data.status === 'ready' ? visibleTodayEvents(data.events, settings, calendars) : [];
  const enabled = calendars.filter((calendar) => calendarPreference(calendar, settings).enabled);
  const partial = data.status === 'ready' && enabled.some(({ id }) => data.unavailable?.includes(id));
  const lookAhead = agendaLookAhead(clock, preferences.timeZone, data, week, settings, calendars);
  const evening = lookAhead?.evening && enabled.length > 0;
  const messages = {
    ready: !enabled.length ? 'No calendars selected.' : partial ? 'Schedule unavailable.' : 'No events today.',
    offline: 'Schedule unavailable.',
    loading: 'Loading schedule…',
    'wall-only': 'Schedule available on the wall display.',
    demo: 'No events today.',
  };
  function renderEvents(entries: readonly TodayEvent[]) {
    return (
        <ol>
          {entries.map((event) => {
            const calendar = calendars.find(({ id }) => id === event.calendar)!;
            return (
              <li key={event.id}>
                <time dateTime={event.startsAt}>{event.allDay ? 'All day' : formatTime(new Date(event.startsAt), preferences)}</time>
                <i style={{ backgroundColor: calendarPreference(calendar, settings).color }} title={calendar.label} aria-hidden="true" />
                <div>
                  <b>{event.title}</b>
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
    <Panel as="article" className="module agenda" aria-label="Calendar">
      <header>
        <h2>{evening ? 'Tomorrow' : 'Today'}</h2>
        {partial || lookAhead?.partial ? <span>Some calendars unavailable</span>
          : !evening && events.length ? <span>{events.length === 1 ? '1 event' : `${events.length} events`}</span> : null}
      </header>
      {evening && lookAhead ? (
        <>
          {lookAhead.tomorrow.length ? renderEvents(lookAhead.tomorrow)
            : <p>{lookAhead.partial ? 'Tomorrow’s schedule is incomplete.' : 'No events tomorrow.'}</p>}
          {lookAhead.tonight.length > 0 && (
            <section>
              <h3>Still ahead tonight</h3>
              {renderEvents(lookAhead.tonight)}
            </section>
          )}
        </>
      ) : events.length ? renderEvents(events) : <p>{messages[data.status]}</p>}
      {lookAhead && enabled.length > 0 && (
        <p className="agenda-week">
          {lookAhead.partial ? (lookAhead.count > 0 ? `At least ${lookAhead.count}` : 'Count unavailable')
            : lookAhead.count}
          {lookAhead.partial && !lookAhead.count ? ' for the next 7 days' : ` ${lookAhead.count === 1 ? 'event' : 'events'} over the next 7 days`}
        </p>
      )}
    </Panel>
  );
}
