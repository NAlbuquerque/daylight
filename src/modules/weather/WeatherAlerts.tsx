import { ChevronDown, ShieldCheck, TriangleAlert } from 'lucide-react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { alertSections } from './alertSections';
import type { WeatherAlert } from './forecast';

export function WeatherAlertBadge({ alerts }: { alerts?: WeatherAlert[] }) {
  const alert = alerts?.[0];
  if (!alert) return null;
  return <div className="weather-alert-badge" data-severity={alert.severity}>
    <TriangleAlert size={16} aria-hidden="true" />
    <span>{alert.event}{alerts.length > 1 ? ` +${alerts.length - 1}` : ''}</span>
  </div>;
}

function AlertText({ text }: { text: string }) {
  // Unwrap hard line breaks from the bulletin without merging paragraphs or list items.
  return text.split(/\r?\n(?:[ \t]*\r?\n)+|\r?\n(?=[ \t]*[-*] )/).map((part, index) =>
    <p key={index}>{part}</p>);
}

const urgencyLabels = new Map([
  ['Immediate', 'Immediate action'], ['Expected', 'Within the next hour'],
  ['Future', 'In the near future'], ['Past', 'No longer urgent'],
]);

function alertTiming(alert: WeatherAlert, date: Intl.DateTimeFormat) {
  const { onsetAt, eventEndsAt, endsAt } = alert;
  if (onsetAt !== undefined && eventEndsAt !== undefined && onsetAt < eventEndsAt) {
    return date.formatRange(onsetAt, eventEndsAt);
  }
  if (eventEndsAt !== undefined) return `Until ${date.format(eventEndsAt)}`;
  if (onsetAt !== undefined) return `Starts ${date.format(onsetAt)}`;
  if (endsAt !== undefined) return `Bulletin expires ${date.format(endsAt)}`;
}

function AlertDetails({ alert, date }: { alert: WeatherAlert; date: Intl.DateTimeFormat }) {
  const sections = alertSections(alert.description, alert.area);
  const urgency = alert.urgency && urgencyLabels.get(alert.urgency);
  const response = alert.response && !['None', 'Unknown'].includes(alert.response)
    ? alert.response === 'AllClear' ? 'All clear' : alert.response : undefined;
  const original = [alert.headline, alert.description, alert.instruction].filter(Boolean).join('\n\n');
  return <div className="weather-alert-details">
    {(alert.instruction || response || urgency) && <section className="weather-alert-action">
      <h3><ShieldCheck aria-hidden="true" />{response || 'Recommended action'}</h3>
      {urgency && <strong>{urgency}</strong>}
      {alert.instruction && <div><AlertText text={alert.instruction} /></div>}
    </section>}
    {!alert.description && alert.headline && <p>{alert.headline}</p>}
    {sections.map(({ title, text }, index) => title === 'Affected areas' && text.length > 200
      ? <details key={index} className="weather-alert-disclosure">
        <summary>{title}<ChevronDown aria-hidden="true" /></summary>
        <AlertText text={text} />
      </details>
      : <section className="weather-alert-section" key={index}>
        <h3>{title}</h3>
        <div><AlertText text={text} /></div>
      </section>)}
    <footer>
      <strong>{alert.sender || 'National Weather Service'}</strong>
      {alert.sentAt !== undefined && <span>Issued {date.format(alert.sentAt)}</span>}
    </footer>
    {original && <details className="weather-alert-disclosure">
      <summary>Original bulletin<ChevronDown aria-hidden="true" /></summary>
      <p className="weather-alert-original">{original}</p>
    </details>}
  </div>;
}

export function WeatherAlerts({ alerts, preferences }: { alerts?: WeatherAlert[]; preferences: RegionalPreferences }) {
  if (!alerts?.length) return null;
  const date = new Intl.DateTimeFormat(preferences.locale, {
    weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    timeZone: preferences.timeZone, timeZoneName: 'short', hour12: preferences.timeFormat === '12h',
  });
  return <section className="weather-station-alerts" aria-label="Active weather alerts">
    {alerts.map(alert => {
      const timing = alertTiming(alert, date);
      return <details key={alert.id} className="weather-alert" data-severity={alert.severity}>
        <summary>
          <TriangleAlert aria-hidden="true" />
          <span>
            <span className="weather-alert-title">
              <strong>{alert.event}</strong>
              {alert.severity !== 'Unknown' && <small>{alert.severity}</small>}
            </span>
            {timing && <span className="weather-alert-timing">{timing}</span>}
          </span>
          <ChevronDown aria-hidden="true" />
        </summary>
        <AlertDetails alert={alert} date={date} />
      </details>;
    })}
  </section>;
}
