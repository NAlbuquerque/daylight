import { Temporal } from 'temporal-polyfill';
import type { CountdownEventType } from './eventTypes.ts';

const secondsPerMinute = 60;
const secondsPerHour = 60 * secondsPerMinute;
const secondsPerDay = 24 * secondsPerHour;

export function countdownWindow(startsAt: string, timeZone: string, eventType?: CountdownEventType) {
  const allDay = startsAt.length === 10;
  const deadline = allDay ? Temporal.PlainDate.from(startsAt).toZonedDateTime(timeZone).epochMilliseconds : Date.parse(startsAt);
  if (!eventType || !Number.isFinite(deadline)) return { deadline, expiresAt: deadline };
  const date = Temporal.Instant.fromEpochMilliseconds(deadline).toZonedDateTimeISO(timeZone).toPlainDate();
  const expiresAt = date.add({ days: 1 }).toZonedDateTime(timeZone).epochMilliseconds;
  return { deadline, expiresAt };
}

export function countdownReading(remaining: number) {
  const seconds = Math.ceil(remaining / 1000);
  if (seconds >= secondsPerDay) return { unit: 'days', value: Math.floor(seconds / secondsPerDay) } as const;
  if (seconds >= secondsPerHour) return {
    unit: 'hours', value: Math.floor(seconds / secondsPerHour),
    remainder: Math.floor(seconds % secondsPerHour / secondsPerMinute),
  } as const;
  if (seconds >= secondsPerMinute) return {
    unit: 'minutes', value: Math.floor(seconds / secondsPerMinute), remainder: seconds % secondsPerMinute,
  } as const;
  return { unit: 'seconds', value: seconds } as const;
}

export function nextCountdownChange(remaining: number) {
  const seconds = Math.ceil(remaining / 1000);
  const step = seconds >= secondsPerDay ? secondsPerDay : seconds >= secondsPerHour ? secondsPerMinute : 1;
  const next = Math.floor(seconds / step) * step - 1;
  return remaining - next * 1000;
}

// An all-day event is a local date. Count midnight boundaries until the final day,
// even when a daylight saving transition makes a day shorter or longer than 24 hours.
export function countdownDisplay(startsAt: string, deadline: number, now: number, timeZone: string) {
  const remaining = deadline - now;
  if (startsAt.length === 10 && remaining > 0) {
    const today = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(timeZone).toPlainDate();
    const days = today.until(Temporal.PlainDate.from(startsAt)).days;
    if (days > 1) {
      const tomorrow = today.add({ days: 1 }).toZonedDateTime(timeZone).epochMilliseconds;
      return { reading: { unit: 'days', value: days } as const, delay: tomorrow - now };
    }
  }
  return { reading: countdownReading(remaining), delay: nextCountdownChange(remaining) };
}
