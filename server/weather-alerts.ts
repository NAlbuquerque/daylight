import type { WeatherAlert } from '../src/modules/weather/forecast.ts';

export function weatherRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}

const severityOrder: WeatherAlert['severity'][] = ['Extreme', 'Severe', 'Moderate', 'Minor', 'Unknown'];

function dateValue(value: unknown) {
  const time = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : undefined;
}

function optionalText(value: unknown) {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

export function readWeatherAlerts(data: unknown, now = Date.now()) {
  const { features } = weatherRecord(data);
  if (!Array.isArray(features)) return undefined;
  const alerts = features.flatMap((feature): WeatherAlert[] => {
    const { id, properties } = weatherRecord(feature);
    const { event, status, messageType, severity, headline, description, instruction, effective, expires, ends,
      senderName, areaDesc, sent, onset, urgency, response } = weatherRecord(properties);
    const eventName = optionalText(event);
    const effectiveAt = dateValue(effective);
    const eventEndsAt = dateValue(ends);
    const expirations = [dateValue(expires), eventEndsAt].filter((time) => time !== undefined);
    const endsAt = expirations.length ? Math.min(...expirations) : undefined;
    if (typeof id !== 'string' || !eventName || status !== 'Actual' || messageType === 'Cancel'
      || (effectiveAt !== undefined && effectiveAt > now) || (endsAt !== undefined && endsAt <= now)) return [];
    return [{
      id, event: eventName, severity: severityOrder.find((value) => value === severity) ?? 'Unknown',
      headline: optionalText(headline), description: optionalText(description), instruction: optionalText(instruction),
      sender: optionalText(senderName), area: optionalText(areaDesc), urgency: optionalText(urgency), response: optionalText(response),
      sentAt: dateValue(sent), onsetAt: dateValue(onset), eventEndsAt, endsAt,
    }];
  });
  return [...new Map(alerts.map((alert) => [alert.id, alert])).values()]
    .sort((a, b) => severityOrder.indexOf(a.severity) - severityOrder.indexOf(b.severity));
}
