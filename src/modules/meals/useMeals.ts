import { useMemo } from 'react';
import { Temporal } from 'temporal-polyfill';
import type { TodaySettings } from '../today/settings';
import { useCalendarDate, useCalendarSnapshot } from '../today/useCalendar';
import { mealWeek, type MealPlan } from './plan';

export function useMeals(timeZone: string, active: boolean, settings: TodaySettings): MealPlan | undefined {
  const sources = Object.entries(settings.calendarPreferences ?? {}).filter(([, value]) => value.meals)
    .map(([id]) => id).sort().join(',');
  const enabled = active && !!sources;
  const date = useCalendarDate(timeZone, enabled);
  const query = new URLSearchParams({ timeZone, meals: '1', date }).toString();
  const result = useCalendarSnapshot(query, enabled, {
    snapshotKey: query + '/' + sources, refreshMs: 5 * 60_000, retryInitial: true,
  });
  return useMemo(() => {
    if (!sources || result?.data.status === 'demo' || result?.calendars.length === 0 && result.data.status === 'ready') {
      return { message: 'Choose “Use in Meals” for a calendar in the phone console.' };
    }
    if (!result || result.data.status === 'loading') return;
    if (result.data.status === 'wall-only') return { message: 'Meals are available on the wall display.' };
    if (result.data.status !== 'ready') return { message: 'Meal plan unavailable.' };
    const stale = result.refreshFailed || !!result.data.unavailable?.length;
    if (stale && !result.data.events.length) return { message: 'Meal plan unavailable.' };
    return { days: mealWeek(Temporal.PlainDate.from(date), timeZone, result.data.events), stale };
  }, [date, timeZone, sources, result]);
}
