import { Temporal } from 'temporal-polyfill';

const secondsPerMinute = 60;
const secondsPerHour = 60 * secondsPerMinute;
const secondsPerDay = 24 * secondsPerHour;

export function countdownDeadline(startsAt: string, timeZone: string) {
  return startsAt.length === 10
    ? Temporal.PlainDate.from(startsAt).toZonedDateTime(timeZone).epochMilliseconds
    : Date.parse(startsAt);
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
