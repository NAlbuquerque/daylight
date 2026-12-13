import { Temporal } from 'temporal-polyfill';
import type { TodayEvent } from '../today/events';

export const mealSlots = ['Breakfast', 'Lunch', 'Dinner'] as const;
type MealSlot = typeof mealSlots[number];
export type MealDay = { date: Temporal.PlainDate } & Record<MealSlot, string[]>;
export type MealPlan = { days: MealDay[]; stale?: boolean } | { message: string };

export function mealWeek(today: Temporal.PlainDate, timeZone: string, events: readonly TodayEvent[]): MealDay[] {
  const days = Array.from({ length: 7 }, (_, index): MealDay => ({
    date: today.add({ days: index }), Breakfast: [], Lunch: [], Dinner: [],
  }));
  for (const event of events) {
    if (event.allDay) continue;
    const local = Temporal.Instant.from(event.startsAt).toZonedDateTimeISO(timeZone);
    const day = days[today.until(local.toPlainDate()).days];
    if (!day) continue;
    const slot = local.hour < 11 ? 'Breakfast' : local.hour < 16 ? 'Lunch' : 'Dinner';
    day[slot].push(event.title);
  }
  return days;
}
