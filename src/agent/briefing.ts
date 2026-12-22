import { Temporal } from 'temporal-polyfill';
import type { RegionalPreferences } from '../domain/dashboard';
import { formatTemperature, formatTime } from '../lib/format';
import { mealSlots, type MealPlan } from '../modules/meals/plan';
import { weatherConditions, type HourlyWeather, type WeatherData } from '../modules/weather/forecast';
import { calendarPreference, type CalendarSnapshot } from '../modules/today/events';
import type { TodaySettings } from '../modules/today/settings';

export interface BriefingSources {
  preferences: RegionalPreferences;
  settings: TodaySettings;
  calendar?: CalendarSnapshot;
  weather?: WeatherData;
  meals?: MealPlan;
  countdowns?: { deadline: number; event: { title: string } }[];
}

export interface BriefingHour extends Pick<HourlyWeather, 'time' | 'condition' | 'night' | 'precipitation'> {
  label: string;
  temperature?: string;
  current: boolean;
  line: string;
}

function title(text: string) {
  return text.replace(/\s+/g, ' ').trim().slice(0, 150);
}

export function todayBriefing(now: Date, { preferences, settings, calendar, weather, meals, countdowns }: BriefingSources) {
  const { timeZone, locale, temperatureUnit } = preferences;
  const local = Temporal.Instant.fromEpochMilliseconds(now.getTime()).toZonedDateTimeISO(timeZone);
  const date = local.toPlainDate().toString();
  const start = local.startOfDay().epochMilliseconds;
  const end = local.add({ days: 1 }).startOfDay().epochMilliseconds;
  const slot = [20, 16, 12, 6].find(hour => local.hour >= hour);
  const slotStart = slot && local.with({ hour: slot, minute: 0, second: 0, millisecond: 0 }).epochMilliseconds;
  // Keep the refresh decision separate from live details like the hourly forecast.
  const changes: string[] = [];
  const heading = new Intl.DateTimeFormat(locale, { timeZone, dateStyle: 'full' }).format(now);
  const lines = [heading + ' · ' + formatTime(now, preferences)];
  const hourly: BriefingHour[] = [];
  if (!weather?.alertsUnavailable) {
    for (const alert of weather?.alerts?.filter(a => !a.endsAt || a.endsAt > now.getTime()).slice(0, 5) ?? []) {
      const warning = `Weather alert · ${title(alert.event)} (${alert.severity})`;
      lines.push(warning);
      if (alert.severity === 'Extreme' || alert.severity === 'Severe') changes.push(warning);
    }
  }
  if (weather?.status === 'ready' && !weather.forecastStale) {
    const temp = (c: number) => formatTemperature(c, preferences) + temperatureUnit;
    const day = weather.week?.find(item => item.date === date) ?? (!weather.week?.[0]?.date ? weather.week?.[0] ?? weather : undefined);
    if (day?.condition === 'storm' || day?.condition === 'snow') changes.push(day.condition);
    if (day && day.high >= 35) changes.push('heat');
    if (day && (day.low ?? day.high) <= 0) changes.push('freeze');
    lines.push(`Now · ${weatherConditions[weather.condition].label}, ${temp(weather.current)}`);
    if (day) lines.push(`Forecast · ${weatherConditions[day.condition].label}, high ${temp(day.high)}` +
      (day.low === undefined ? '' : `, low ${temp(day.low)}`));
    for (const hour of weather.station?.hourly ?? []) {
      if (hour.time + 3_600_000 <= now.getTime() || hour.time >= end) continue;
      const { time, condition, night, precipitation } = hour;
      if (hour.temperature === undefined && precipitation === undefined) continue;
      const label = formatTime(new Date(time), preferences);
      const temperature = hour.temperature === undefined ? undefined : temp(hour.temperature);
      const chance = precipitation === undefined ? undefined : precipitation + '% chance of precipitation';
      hourly.push({ time, condition, night, precipitation, label, temperature, current: time <= now.getTime(),
        line: [label, temperature, chance].filter(Boolean).join(' · ') });
    }
    if (weather.rainExpectedBy && weather.rainExpectedBy > now.getTime() && weather.rainExpectedBy < end) {
      lines.push('Rain expected by ' + formatTime(new Date(weather.rainExpectedBy), preferences));
    }
  }
  for (const item of countdowns?.filter(c => c.deadline >= start && c.deadline < end).slice(0, 5) ?? []) {
    lines.push('Countdown today · ' + title(item.event.title));
  }
  if (calendar?.data.status === 'ready' && !calendar.refreshFailed) {
    const { unavailable, events } = calendar.data;
    const enabled = new Set(calendar.calendars.filter(c => calendarPreference(c, settings).enabled && !unavailable?.includes(c.id)).map(c => c.id));
    // An appointment moving from upcoming to in progress or past is not an edit.
    const plans = events.filter(e => enabled.has(e.calendar) && Date.parse(e.startsAt) < end
      && (e.allDay || Date.parse(e.endsAt ?? e.startsAt) >= (slotStart ?? start)));
    for (const event of plans.slice(0, 24)) {
      changes.push(JSON.stringify([title(event.title), event.allDay, event.startsAt, event.endsAt]));
    }
    const remaining = plans.filter(e => e.allDay || Date.parse(e.endsAt ?? e.startsAt) >= now.getTime());
    for (const event of remaining.slice(0, 24)) {
      const from = new Date(event.startsAt);
      const until = event.endsAt && Date.parse(event.endsAt) < end ? new Date(event.endsAt) : undefined;
      const when = event.allDay ? 'All day' : (from < now ? 'In progress' : formatTime(from, preferences))
        + (until ? ' – ' + formatTime(until, preferences) : '');
      lines.push(when + ' · ' + title(event.title));
    }
    if (remaining.length > 24) lines.push('Additional events omitted');
  }
  if (meals && 'days' in meals && !meals.stale) {
    const day = meals.days.find(d => d.date.toString() === date);
    if (day) for (const slot of mealSlots) {
      if (!day[slot].length) continue;
      const meal = slot + ' · ' + day[slot].map(title).join(', ').slice(0, 450);
      lines.push(meal);
      changes.push(meal);
    }
  }
  const revision = slot ? JSON.stringify([date, slot, timeZone, locale, temperatureUnit, preferences.timeFormat, changes.sort()]) : '';
  return { lines, hourly, revision };
}
