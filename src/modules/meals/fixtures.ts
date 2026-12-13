import { Temporal } from 'temporal-polyfill';
import type { TodayEvent } from '../today/events';
import { mealWeek } from './plan';

export function sampleMeals(today: Temporal.PlainDate, timeZone: string): TodayEvent[] {
  function dish(offset: number, hour: number, title: string) {
    const start = today.add({ days: offset }).toZonedDateTime({ timeZone, plainTime: { hour } });
    return { id: title, title, calendar: 'family', startsAt: start.toInstant().toString() };
  }
  return [
    dish(0, 8, 'Oatmeal'), dish(0, 12, 'Garlic chicken pasta'), dish(0, 18, 'Eggplant parm'),
    dish(1, 18, 'Burgers'), dish(1, 18, 'Corn salad'), dish(2, 12, 'Tomato soup'),
    dish(4, 18, 'Takeout Chinese'), dish(5, 8, 'Pancakes'), dish(5, 18, 'Pizza'),
    dish(6, 18, 'Lemon chicken with roasted potatoes and green beans'),
  ];
}

const date = Temporal.PlainDate.from('2026-12-13');
const zone = 'America/New_York';
const days = mealWeek(date, zone, sampleMeals(date, zone));
export const mealFixtures = {
  typical: { label: 'Family week', data: { meals: { days } } },
  empty: { label: 'Empty week', data: { meals: { days: mealWeek(date, zone, []) } } },
  stale: { label: 'Last synced meals', data: { meals: { days, stale: true } } },
  offline: { label: 'Offline', data: { meals: { message: 'Meal plan unavailable.' } } },
  loading: { label: 'Loading', data: { meals: { message: 'Loading meals…' } } },
};
