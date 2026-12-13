// @vitest-environment jsdom
import { Temporal } from 'temporal-polyfill';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { defaultTodaySettings } from '../today/settings';
import { MealsCard } from './MealsCard';
import { mealWeek } from './plan';
import { useMeals } from './useMeals';

const zone = 'America/New_York';
const settings = { ...defaultTodaySettings, calendarPreferences: {
  family: { enabled: false, meals: true, color: '#112233' },
} };
const dish = (title: string, startsAt: string) => ({ id: title, title, startsAt, calendar: 'family' });

it('groups notes and dishes by wall time across a DST change and keeps seven dates', () => {
  const days = mealWeek(Temporal.PlainDate.from('2026-11-01'), zone, [
    dish('Earlier', '2026-11-01T03:59Z'),
    dish('Oats', '2026-11-01T15:59Z'),
    dish('Pasta', '2026-11-01T16:00Z'),
    dish('Salad', '2026-11-01T20:59Z'),
    dish('Pizza', '2026-11-01T21:00Z'),
    dish('Takeout', '2026-11-02T04:59Z'),
    dish('Soup', '2026-11-08T04:59Z'),
    dish('Later', '2026-11-08T05:00Z'),
  ]);
  expect(days).toHaveLength(7);
  expect(days[0]).toMatchObject({ Breakfast: ['Oats'], Lunch: ['Pasta', 'Salad'], Dinner: ['Pizza', 'Takeout'] });
  expect(days[1]).toMatchObject({ Breakfast: [], Lunch: [], Dinner: [] });
  expect(days[6].Dinner).toEqual(['Soup']);
});

function Preview({ active = true, connected = true }) {
  const plan = useMeals(zone, active, connected ? settings : defaultTodaySettings);
  return <MealsCard plan={plan} size="wide" locale="en-US" />;
}

it('resets at local midnight, keeps stale meals, and polls only while needed', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T04:59:59Z'));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({
    calendars: [{ id: 'family' }],
    data: { status: 'ready', events: [dish('Pizza', '2026-12-13T23:00Z'), dish('Oatmeal', '2026-12-14T13:00Z')] },
  }));
  vi.stubGlobal('fetch', fetcher);
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<Preview connected={false} />));
    expect(fetcher).not.toHaveBeenCalled();
    await act(async () => root.render(<Preview />));
    expect(host.querySelectorAll('tbody tr')).toHaveLength(7);
    expect(host.querySelector('tbody tr')?.textContent).toBe('TodayPizza');
    const list = host.querySelector<HTMLElement>('.meal-week')!;
    list.scrollTop = 80;
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(host.querySelector('.meal-week')?.scrollTop).toBe(0);
    expect(host.querySelector('tbody tr')?.textContent).toBe('TodayOatmeal');
    expect(fetcher).toHaveBeenCalledTimes(2);
    fetcher.mockRejectedValueOnce(new Error('Offline'));
    await act(async () => vi.advanceTimersByTimeAsync(300_000));
    expect(host.textContent).toContain('out of date');
    expect(host.textContent).toContain('Oatmeal');
    await act(async () => root.render(<Preview active={false} />));
    await act(async () => vi.advanceTimersByTimeAsync(600_000));
    expect(fetcher).toHaveBeenCalledTimes(3);
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
