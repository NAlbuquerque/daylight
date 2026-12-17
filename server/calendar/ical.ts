import { rememberInvitees } from './family.ts';
import { createHash } from 'node:crypto';
import { expandRecurringEvent, sync, type VAlarm } from 'node-ical';
import { Temporal } from 'temporal-polyfill';
import type { TodayEvent } from '../../src/modules/today/events.ts';
import type { CalendarDay } from './source.ts';

function calendarText(value: unknown) {
  const text = typeof value === 'object' && value !== null && 'val' in value ? value.val : value;
  return typeof text === 'string' ? text.trim() : undefined;
}

// One persistent reminder per occurrence, starting with its first display or audio alarm.
function firstAlert(alarms: VAlarm[], start: string, end: string, zone: string) {
  const instant = (value: string) => value.length === 10
    ? Temporal.PlainDate.from(value).toZonedDateTime(zone)
    : Temporal.Instant.from(value).toZonedDateTimeISO(zone);
  let earliest = Infinity;
  for (const alarm of alarms) {
    if (alarm.action !== 'DISPLAY' && alarm.action !== 'AUDIO') continue;
    // node-ical wraps parameterized triggers even though its declaration says string.
    const trigger = alarm.trigger as
      string | { val: string; params: { RELATED?: string } };
    try {
      const value = typeof trigger === 'string' ? trigger : trigger.val;
      const base = typeof trigger !== 'string' && trigger.params.RELATED === 'END' ? end : start;
      const at = /^[+-]?P/.test(value)
        ? instant(base).add(Temporal.Duration.from(value))
        : Temporal.Instant.from(value);
      earliest = Math.min(earliest, at.epochMilliseconds);
    } catch { /* An invalid alarm should not hide the event. */ }
  }
  return Number.isFinite(earliest) ? new Date(earliest).toISOString() : undefined;
}

export function readICalendar(input: string, calendar: string, day: CalendarDay): TodayEvent[] {
  const parsed = sync.parseICS(input);
  if (!parsed.vcalendar) throw new Error('Invalid iCalendar data.');
  const dayStart = new Date(`${day.date}T00:00:00`);
  const dayEnd = new Date(`${day.endDate}T00:00:00`);
  const events: TodayEvent[] = [];
  for (const item of Object.values(parsed)) {
    if (item?.type !== 'VEVENT' || item.status?.toUpperCase() === 'CANCELLED') continue;
    const allDay = item.datetype === 'date' || item.start?.dateOnly === true;
    const from = allDay ? dayStart : day.start;
    const end = allDay ? dayEnd : day.end;
    const instances = expandRecurringEvent(item, {
      from,
      to: new Date(end.getTime() - 1),
      expandOngoing: day.includeOngoing,
    });
    for (const instance of instances) {
      if (instance.event.status?.toUpperCase() === 'CANCELLED'
        || (instance.start < from && instance.end <= from)) continue;
      const start = instance.start;
      const dateOnly = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const startsAt = instance.isFullDay ? start < dayStart ? day.date : dateOnly(start) : start.toISOString();
      const endsAt = instance.isFullDay ? dateOnly(instance.end) : instance.end.toISOString();
      const id = createHash('sha256').update(JSON.stringify([calendar, item.uid, instance.start])).digest('hex');
      const alarms = instance.event.alarms ?? item.alarms;
      const alertAt = alarms && firstAlert(alarms, instance.isFullDay ? dateOnly(start) : startsAt, endsAt, day.timeZone);
      const event: TodayEvent = {
        ...(alertAt && { alertAt }),
        id, calendar, startsAt, endsAt,
        allDay: instance.isFullDay,
        title: calendarText(instance.summary)?.slice(0, 300) || 'Untitled event',
        location: calendarText(instance.event.location)?.slice(0, 300) || undefined,
      };
      rememberInvitees(event, instance.event.attendee ?? item.attendee);
      events.push(event);
    }
  }
  return events;
}
