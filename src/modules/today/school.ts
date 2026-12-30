import type { WeekAhead } from './events';

export function schoolDays(events: NonNullable<WeekAhead['school']>['events'], today: string, tomorrow: string, evening: boolean) {
  const start = evening ? tomorrow : today;
  const days = new Map<string, { date: string; label: string; early: boolean }>();
  for (const { startsAt: date, title } of events) {
    if (date < start) continue;
    const closed = /^(no school|school closed)\b/i.test(title.trim());
    const letter = /^([ab])[- ]day\b/i.exec(title.trim())?.[1].toUpperCase();
    if (!closed && !letter) continue;
    const previous = days.get(date);
    if (previous?.label === 'No School') continue;
    const label = closed ? 'No School' : `${letter} Day`;
    days.set(date, { date, label: !closed && previous && previous.label !== label ? 'Check schedule' : label,
      early: !closed && (/early dismissal/i.test(title) || !!previous?.early) });
  }
  const current = days.get(start);
  const next = [...days.values()].sort((a, b) => a.date.localeCompare(b.date))
    .find(day => day.date > start && day.label !== 'No School');
  return [...(current ? [current] : []), ...(next ? [next] : [])];
}
