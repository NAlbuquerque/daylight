import { ChevronDown, TriangleAlert } from 'lucide-react';
import type { RegionalPreferences } from '../../domain/dashboard';
import type { WeatherAlert } from './forecast';

export function WeatherAlertBadge({ alerts }: { alerts?: WeatherAlert[] }) {
  const alert = alerts?.[0];
  if (!alert) return null;
  return <div className="weather-alert-badge" data-severity={alert.severity}>
    <TriangleAlert size={16} aria-hidden="true" />
    <span>{alert.event}{alerts.length > 1 ? ` +${alerts.length - 1}` : ''}</span>
  </div>;
}

export function WeatherAlerts({ alerts, preferences }: { alerts?: WeatherAlert[]; preferences: RegionalPreferences }) {
  if (!alerts?.length) return null;
  const formatDate = new Intl.DateTimeFormat(preferences.locale, {
    weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: preferences.timeZone, hour12: preferences.timeFormat === '12h',
  });
  return <section className="weather-station-alerts" aria-label="Active weather alerts">
    {alerts.map((alert) => <details key={alert.id} data-severity={alert.severity}>
      <summary>
        <TriangleAlert aria-hidden="true" />
        <span><strong>{alert.event}</strong>
          {alert.endsAt !== undefined && <small>Until {formatDate.format(alert.endsAt)}</small>}
        </span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className="weather-alert-details">
        {alert.headline && <strong>{alert.headline}</strong>}
        {alert.description && <p>{alert.description}</p>}
        {alert.instruction && <p>{alert.instruction}</p>}
        <small>National Weather Service</small>
      </div>
    </details>)}
  </section>;
}
