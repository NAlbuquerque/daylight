import { familyEvents } from './familyEvents';
import { Temporal } from 'temporal-polyfill';
import { sampleCalendars, type CalendarSnapshot, type TodayEvent } from '../modules/today/events';
import { todayFixtures } from '../modules/today/fixtures';
import { sampleWeather, type WeatherData } from '../modules/weather/forecast';
import type { WallScenarios } from './wallScenarios';

const hour = 60 * 60_000;

export function wallWeather(scenario: WallScenarios['weather'], now: number, timeZone: string): WeatherData {
  if (scenario === 'offline') return { status: 'offline' };
  const date = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(timeZone).toPlainDate();
  const snow = scenario === 'snow';
  const wet = scenario === 'rain' || scenario === 'alert';
  const condition = scenario === 'alert' ? 'storm' : wet ? 'rain' : snow ? 'snow' : 'sunny';
  const current = snow ? -3 : wet ? 11 : 18;
  const day = { condition, high: current + 3, low: current - 5 } as const;
  const week = [day, ...(sampleWeather.status === 'ready' ? sampleWeather.week?.slice(1) ?? [] : [])];
  const outlook = [...week, ...week.slice(1, 4)].map((forecast, index) => {
    const local = date.add({ days: index });
    const midnight = local.toZonedDateTime(timeZone);
    const rainy = ['rain', 'storm', 'snow'].includes(forecast.condition);
    const uvIndex = rainy ? 2 : 5;
    const hours = Array.from({ length: midnight.hoursInDay }, (_, i) => {
      const time = midnight.add({ hours: i });
      const light = Math.max(0, Math.sin((time.hour - 7) * Math.PI / 11));
      const temperature = Math.round((forecast.low ?? 0) + (forecast.high - (forecast.low ?? 0)) * light);
      return { time: time.epochMilliseconds, temperature, condition: forecast.condition, night: !light,
        feelsLike: temperature - 2, humidity: Math.round(85 - 35 * light), wind: 12 + i % 6, gusts: 22 + i % 6,
        precipitation: Math.round((rainy ? 40 : 5) + light * (rainy ? 50 : 10)), uvIndex: Math.round(light * uvIndex) };
    });
    return { ...forecast, hours, date: local.toString(), uvIndex, probability: rainy ? 90 : 15, amount: rainy ? 8 : 0,
      sunrise: local.toZonedDateTime({ timeZone, plainTime: '07:10' }).epochMilliseconds,
      sunset: local.toZonedDateTime({ timeZone, plainTime: '17:15' }).epochMilliseconds };
  });
  const upcoming = outlook.slice(0, 2).flatMap(day => day.hours).filter(hour => hour.time + 3_600_000 > now);
  return {
    outlook, ...day, status: 'ready', current, location: 'Sample neighborhood', forecastStale: scenario === 'stale',
    week: week.map((forecast, index) => ({ ...forecast, date: date.add({ days: index }).toString() })),
    station: {
      feelsLike: current - 2, humidity: wet ? 89 : 57, dewPoint: current - 5, pressure: 1018,
      visibility: wet ? 4300 : 16000, wind: wet ? 26 : 12, direction: 315, gusts: wet ? 49 : 19, uvIndex: wet ? 2 : 5,
      sunrise: date.toZonedDateTime({ timeZone, plainTime: '07:10' }).epochMilliseconds,
      sunset: date.toZonedDateTime({ timeZone, plainTime: '17:15' }).epochMilliseconds,
      hourly: Array.from({ length: 12 }, (_, index) => ({
        time: now + index * hour, condition, night: upcoming[index]?.night, temperature: current + Math.round(3 * Math.sin(index / 3)),
        precipitation: wet || snow ? 65 + (index % 4) * 10 : 5 + (index % 3) * 5,
        wind: 10 + (index % 4) * 3, snowfall: snow ? 0.6 + (index % 3) * 0.3 : undefined,
      })),
    },
    alerts: scenario === 'alert' ? [{ id: 'sample-alert', event: 'Severe Thunderstorm Warning', severity: 'Severe',
      headline: 'Sample warning for the preview area', sender: 'NWS Preview', urgency: 'Immediate', response: 'Shelter',
      sentAt: now - 5 * 60_000, onsetAt: now, eventEndsAt: now + hour, endsAt: now + hour,
      description: '* WHAT...Strong thunderstorms with damaging wind gusts.\n\n* WHERE...Sample neighborhood.\n\n* IMPACTS...Trees and power lines may be damaged.',
      instruction: 'Move indoors and stay away from windows.' }] : [],
  };
}

export function wallCalendar(scenario: WallScenarios['calendar'], query: URLSearchParams, now: number, timeZone: string): CalendarSnapshot {
  const calendars = [...sampleCalendars];
  if (scenario === 'offline') return { calendars, data: { status: 'offline' }, upcoming: { status: 'offline' } };

  const date = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(timeZone).toPlainDate();
  const weekOf = query.get('weekOf');
  const month = query.get('month');
  const start = weekOf ? Temporal.PlainDate.from(weekOf) : month ? Temporal.PlainDate.from(`${month}-01`) : date;
  const dateTime = (day: Temporal.PlainDate, time: string) => day.toZonedDateTime({ timeZone, plainTime: time }).toInstant().toString();
  const template = scenario === 'busy'
    ? [...todayFixtures.busy.data.events, todayFixtures.overlapping.data.events[1]].sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    : scenario === 'family' ? familyEvents
    : scenario === 'long' ? todayFixtures.long.data.events : todayFixtures.typical.data.events;
  const unavailable = scenario === 'partial' ? ['sports'] : undefined;
  function sampleDay(day: Temporal.PlainDate): TodayEvent[] {
    return template.filter(({ calendar }) => !unavailable?.includes(calendar)).map((event) => ({
      ...event, id: `${day}-${event.id}`, startsAt: dateTime(day, event.startsAt.slice(11, 16)),
    }));
  }
  const alerts = scenario === 'alerts' || scenario === 'pending';
  const travelStart = now + (alerts ? 36 * 60_000 : hour);
  const recycling: TodayEvent = { id: 'mock-bins', calendar: 'family', title: 'Recycling Day', allDay: true,
    startsAt: date.toString(), alertAt: new Date(now).toISOString() };
  const travel = { id: 'mock-trip', calendar: 'sports', title: 'Softball practice', location: 'Riverside Field',
    startsAt: new Date(travelStart).toISOString() };
  const days = scenario === 'busy' || scenario === 'family' ? 1 : 2;
  const events = scenario === 'empty' ? [] : weekOf || month
    ? Array.from({ length: month ? start.daysInMonth : 7 }, (_, index) => index % days === 0 ? sampleDay(start.add({ days: index })) : []).flat()
    : alerts ? [{ ...recycling, title: scenario === 'pending' ? 'School concert' : recycling.title }, travel] : scenario === 'travel' ? [travel] : sampleDay(start);
  const tomorrow = date.add({ days: 1 });
  const birthday = { id: 'mock-birthday', calendar: 'family', title: 'Alex’s birthday', startsAt: date.add({ days: 4 }).toString(), eventType: 'Birthday' } as const;
  return {
    calendars, data: { status: 'ready', events, unavailable },
    reminders: scenario === 'pending' && query.has('week') ? [
      'Recycling Day', 'Trash collection', 'Water plants', 'Return library books', 'Pack gym bag',
      'Pick up dry cleaning', 'Bring snacks', 'Change air filter', 'Charge bike lights', 'Recycling Day',
    ].map((title, index) => ({
      id: 'mock-reminder-' + index, title, calendar: 'family',
      startsAt: date.subtract({ days: index }).toString(), alertAt: new Date(now - index * hour).toISOString(),
    })) : undefined,
    travelCalendars: alerts || scenario === 'travel' ? ['sports'] : [],
    week: query.has('week') ? { fromDate: tomorrow.toString(), events: scenario === 'empty' ? [] : sampleDay(tomorrow), unavailable } : undefined,
    upcoming: query.has('upcoming') ? { status: 'ready', events: scenario === 'empty' ? [] : [birthday] } : undefined,
  };
}
