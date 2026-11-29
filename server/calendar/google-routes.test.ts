import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TodayEvent } from '../../src/modules/today/events.ts';
import { nextTravelEvent } from '../../src/modules/today/travel.ts';
import { estimateDrive } from './google-routes.ts';

const event: TodayEvent = {
  id: 'event-id',
  calendar: 'family',
  startsAt: '2026-11-29T21:00:00Z',
  title: 'Practice',
  location: '45 Example Ave, Example Town',
};
const route = {
  routes: [{ duration: '1620s', staticDuration: '1140s' }],
  geocodingResults: { origin: { placeId: 'example-home' }, destination: { placeId: 'example-venue' } },
};

afterEach(() => vi.unstubAllGlobals());

describe('Google Maps travel estimates', () => {
  it('only selects upcoming timed events on approved calendars with usable locations', () => {
    const now = Date.parse('2026-11-29T19:30:00Z');
    const ineligible = [
      { ...event, id: 'all-day', allDay: true },
      { ...event, id: 'other-calendar', calendar: 'school' },
      { ...event, id: 'video-call', location: 'https://example.test/meeting' },
      { ...event, id: 'later', startsAt: '2026-11-29T22:00:00Z' },
      { ...event, id: 'ongoing', startsAt: '2026-11-29T19:00:00Z' },
    ];
    expect(nextTravelEvent([...ineligible, event], ['family'], now)).toEqual(event);
    expect(nextTravelEvent([event], [], now)).toBeUndefined();
  });

  it('sends only the route addresses and calculates a buffered leave-by time', async () => {
    const request = vi.fn<(url: string, options: RequestInit) => Promise<Response>>().mockResolvedValue(Response.json(route));
    vi.stubGlobal('fetch', request);

    expect(await estimateDrive('test-key', '10 Example Lane', event, 10)).toEqual({
      eventId: 'event-id', leaveBy: '2026-11-29T20:23:00.000Z', minutes: 27, trafficMinutes: 8,
    });
    const [url, options] = request.mock.calls[0];
    expect(url).toBe('https://routes.googleapis.com/directions/v2:computeRoutes');
    expect(new Headers(options.headers).get('X-Goog-Api-Key')).toBe('test-key');
    expect(JSON.parse(options.body as string)).toEqual({
      origin: { address: '10 Example Lane' },
      destination: { address: event.location },
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_AWARE',
    });
  });

  it('suppresses incomplete geocoding and estimates returned without traffic', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({
        ...route, geocodingResults: { ...route.geocodingResults, destination: { placeId: 'venue', partialMatch: true } },
      }))
      .mockResolvedValueOnce(Response.json({
        ...route, fallbackInfo: { routingMode: 'FALLBACK_TRAFFIC_UNAWARE' },
      }));
    vi.stubGlobal('fetch', request);
    await expect(estimateDrive('test-key', '10 Example Lane', event, 0)).resolves.toBeNull();
    await expect(estimateDrive('test-key', '10 Example Lane', event, 0)).resolves.toBeNull();
  });
});
