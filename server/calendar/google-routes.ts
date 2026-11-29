import type { TodayEvent } from '../../src/modules/today/events.ts';
import type { TravelEstimate } from '../../src/modules/today/travel.ts';

interface GoogleRouteResponse {
  routes?: { duration?: string; staticDuration?: string }[];
  fallbackInfo?: { routingMode?: string };
  geocodingResults?: {
    origin?: { partialMatch?: boolean; placeId?: string };
    destination?: { partialMatch?: boolean; placeId?: string };
  };
}

function seconds(value?: string) {
  if (!value || !/^\d+(?:\.\d+)?s$/.test(value)) return;
  const duration = Number(value.slice(0, -1));
  if (Number.isFinite(duration)) return duration;
}

export async function estimateDrive(
  key: string,
  origin: string,
  event: TodayEvent,
  bufferMinutes: number,
): Promise<TravelEstimate | null> {
  if (!event.location) return null;
  const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': 'routes.duration,routes.staticDuration,fallbackInfo.routingMode,geocodingResults',
    },
    body: JSON.stringify({
      origin: { address: origin },
      destination: { address: event.location.replace(/\s+/g, ' ').trim() },
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_AWARE',
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) {
    console.warn(`Google Routes request failed (HTTP ${response.status}).`);
    return null;
  }

  const result = await response.json() as GoogleRouteResponse;
  const route = result.routes?.[0];
  const waypoints = [result.geocodingResults?.origin, result.geocodingResults?.destination];
  if (waypoints.some((waypoint) => !waypoint?.placeId || waypoint.partialMatch)
    || result.fallbackInfo?.routingMode === 'FALLBACK_TRAFFIC_UNAWARE') return null;

  const duration = seconds(route?.duration);
  if (duration === undefined || duration <= 0 || duration > 24 * 3600) return null;
  const baseline = seconds(route?.staticDuration);
  const start = Date.parse(event.startsAt);
  return {
    eventId: event.id,
    leaveBy: new Date(start - duration * 1000 - bufferMinutes * 60_000).toISOString(),
    minutes: Math.ceil(duration / 60),
    trafficMinutes: baseline === undefined ? undefined : Math.max(0, Math.round((duration - baseline) / 60)),
  };
}
