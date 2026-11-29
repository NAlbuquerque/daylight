import type { TodayData, TodayEvent } from './events';
import type { TravelEstimate } from './travel';

interface TodayFixture {
  label: string;
  data: TodayData;
  travel?: { estimate: TravelEstimate; clock: Date };
}

const typicalEvents: readonly TodayEvent[] = [
  { id: 'school', calendar: 'school', startsAt: '2026-12-06T08:00:00-05:00', title: 'School — A Day', detail: 'Drop-off' },
  { id: 'softball', calendar: 'sports', startsAt: '2026-12-06T15:30:00-05:00', title: 'Softball practice', location: 'Riverside Field' },
  { id: 'dinner', calendar: 'family', startsAt: '2026-12-06T18:15:00-05:00', title: 'Dinner at home', detail: 'Taco night' },
];

const travelFixture = {
  data: { status: 'ready', events: typicalEvents.slice(1) },
  travel: {
    estimate: { eventId: 'softball', leaveBy: '2026-12-06T14:53:00-05:00', minutes: 27, trafficMinutes: 8 },
    clock: new Date('2026-12-06T14:30:00-05:00'),
  },
} satisfies Omit<TodayFixture, 'label'>;

export const todayFixtures = {
  typical: { label: 'Typical day', data: { status: 'ready', events: typicalEvents } },
  busy: {
    label: 'Busy day',
    data: {
      status: 'ready',
      events: [
        typicalEvents[0],
        { id: 'library', calendar: 'school', startsAt: '2026-12-06T10:00:00-05:00', title: 'Library visit', location: 'School library' },
        { id: 'lunch', calendar: 'family', startsAt: '2026-12-06T12:00:00-05:00', title: 'Family lunch', location: 'Home' },
        ...typicalEvents.slice(1),
      ],
    },
  },
  overlapping: {
    label: 'Overlapping events',
    data: {
      status: 'ready',
      events: [
        typicalEvents[1],
        {
          id: 'concert', calendar: 'school', startsAt: typicalEvents[1].startsAt,
          title: 'School concert', location: 'School auditorium',
        },
        typicalEvents[2],
      ],
    },
  },
  long: {
    label: 'Long event title',
    data: {
      status: 'ready',
      events: [{
        id: 'rehearsal', calendar: 'school', startsAt: '2026-12-06T15:30:00-05:00',
        title: 'After-school winter concert rehearsal and family pickup',
        location: 'Performing arts entrance on the north side of the school.',
      }],
    },
  },
  travel: { ...travelFixture, label: 'Travel estimate' },
  leaveNow: {
    ...travelFixture,
    label: 'Travel estimate (leave now)',
    travel: { ...travelFixture.travel, clock: new Date('2026-12-06T14:55:00-05:00') },
  },
  empty: { label: 'Empty day', data: { status: 'ready', events: [] } },
  offline: { label: 'Offline', data: { status: 'offline' } },
} satisfies Record<string, TodayFixture>;
