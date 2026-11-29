import type { TodayEvent } from './events.ts';

export interface TravelEstimate {
  eventId: string;
  leaveBy: string;
  minutes: number;
  trafficMinutes?: number;
}

export const travelRefreshMs = 10 * 60_000;

export function nextTravelEvent(events: readonly TodayEvent[], calendars: readonly string[], now: number) {
  return events.find((event) => {
    const until = Date.parse(event.startsAt) - now;
    const location = event.location?.trim();
    return !event.allDay && calendars.includes(event.calendar) && until > 0 && until <= 2 * 60 * 60_000
      && location && !/^(?:online\b|virtual\b|zoom\b|https?:|www\.|tel:)/i.test(location);
  });
}
