import type { RegionalPreferences } from '../../domain/dashboard';
import { formatTime } from '../../lib/format';
import { Panel } from '../../ui/Panel';
import { calendarPreference, sampleCalendars, visibleTodayEvents, type CalendarInfo, type TodayData } from './events';
import type { TravelEstimate } from './travel';
import type { TodaySettings } from './settings';

export function TodayCard({ preferences, data, settings, calendars = sampleCalendars, travel, previewTime }: {
  preferences: RegionalPreferences;
  data: TodayData;
  calendars?: readonly CalendarInfo[];
  settings: TodaySettings;
  travel?: TravelEstimate | null;
  previewTime?: Date;
}) {
  const now = travel ? (previewTime?.getTime() ?? Date.now()) : 0;
  const events = data.status === 'ready' ? visibleTodayEvents(data.events, settings, calendars) : [];
  const enabled = calendars.filter((calendar) => calendarPreference(calendar, settings).enabled);
  const partial = data.status === 'ready' && enabled.some(({ id }) => data.unavailable?.includes(id));
  const messages = {
    ready: !enabled.length ? 'No calendars selected.' : partial ? 'Schedule unavailable.' : 'No events today.',
    offline: 'Schedule unavailable.',
    loading: 'Loading schedule…',
    'wall-only': 'Schedule available on the wall display.',
    demo: 'No events today.',
  };
  return (
    <Panel as="article" className="module agenda" aria-label="Today">
      <header>
        <h2>Today</h2>
        {events.length ? <span>{partial ? 'Some calendars unavailable' : events.length === 1 ? '1 event' : `${events.length} events`}</span> : null}
      </header>
      {events.length ? (
        <ol>
          {events.map((event) => {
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
      ) : <p>{messages[data.status]}</p>}
    </Panel>
  );
}
