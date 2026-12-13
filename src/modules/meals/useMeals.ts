import { useEffect, useMemo, useState } from 'react';
import { Temporal } from 'temporal-polyfill';
import type { TodaySettings } from '../today/settings';
import { useCalendarSnapshot } from '../today/useCalendar';
import { mealWeek, type MealPlan } from './plan';

export function useMeals(timeZone: string, active: boolean, settings: TodaySettings): MealPlan | undefined {
  const sources = Object.entries(settings.calendarPreferences ?? {}).filter(([, value]) => value.meals)
    .map(([id]) => id).sort().join(',');
  const enabled = active && !!sources;
  const [date, setDate] = useState(() => Temporal.Now.plainDateISO(timeZone).toString());
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      const now = Temporal.Now.zonedDateTimeISO(timeZone);
      setDate(now.toPlainDate().toString());
      const midnight = now.add({ days: 1 }).startOfDay();
      timer = setTimeout(schedule, midnight.epochMilliseconds - now.epochMilliseconds);
    }
    schedule();
    return () => clearTimeout(timer);
  }, [enabled, timeZone]);

  const query = new URLSearchParams({ timeZone, meals: '1', date }).toString();
  const result = useCalendarSnapshot(query, enabled, {
    snapshotKey: timeZone + '/' + sources, keepRanges: true, refreshMs: 5 * 60_000,
  });
  return useMemo(() => {
    if (!active) return;
    if (!sources || result?.data.status === 'demo' || result?.calendars.length === 0 && result.data.status === 'ready') {
      return { message: 'Choose “Use in Meals” for a calendar in the phone console.' };
    }
    if (!result || result.data.status === 'loading') return { message: 'Loading meals…' };
    if (result.data.status === 'wall-only') return { message: 'Meals are available on the wall display.' };
    if (result.data.status !== 'ready') return { message: 'Meal plan unavailable.' };
    const stale = result.refreshFailed || !!result.data.unavailable?.length;
    if (stale && !result.data.events.length) return { message: 'Meal plan unavailable.' };
    return { days: mealWeek(Temporal.PlainDate.from(date), timeZone, result.data.events), stale };
  }, [active, date, timeZone, sources, result]);
}
