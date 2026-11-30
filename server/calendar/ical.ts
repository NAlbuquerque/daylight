import { createHash } from 'node:crypto';
import { expandRecurringEvent, sync } from 'node-ical';
import type { TodayEvent } from '../../src/modules/today/events.ts';
import type { CalendarDay } from './source.ts';

function calendarText(value: unknown) {
  const text = typeof value === 'object' && value !== null && 'val' in value ? value.val : value;
  return typeof text === 'string' ? text.trim() : undefined;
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
      events.push({
        id, calendar, startsAt, endsAt,
        allDay: instance.isFullDay,
        title: calendarText(instance.summary)?.slice(0, 300) || 'Untitled event',
        location: calendarText(instance.event.location)?.slice(0, 300) || undefined,
      });
    }
  }
  return events;
}
