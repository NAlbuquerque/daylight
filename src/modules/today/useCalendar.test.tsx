// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CalendarSnapshot } from './events';
import { useCalendarSnapshot } from './useCalendar';

const calendars = [{ id: 'family', label: 'Family', color: '#456744' }, { id: 'school', label: 'School', color: '#664788' }];
const event = (title: string, calendar = 'family') => ({ id: title, title, calendar, startsAt: '2026-12-03T12:00:00Z' });
const ready = (events: ReturnType<typeof event>[], unavailable?: string[]): CalendarSnapshot => ({
  calendars, data: { status: 'ready', events, unavailable },
});
const respond = (value: CalendarSnapshot) => new Response(JSON.stringify(value));
const request = vi.fn<typeof fetch>();
const week = 'weekOf=2026-12-02';
const later = 'weekOf=2026-12-09';
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

function Range({ query, active = true, fallbackKey }: { query: string; active?: boolean; fallbackKey?: string }) {
  const result = useCalendarSnapshot(query, active, { keepRanges: true, fallbackKey });
  const data = result?.data;
  return <output>{data?.status === 'ready' ? data.events.map(({ title }) => title).join(',') : data?.status}
    {result?.refreshFailed && ' (refresh failed)'}</output>;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  request.mockReset();
  vi.stubGlobal('fetch', request);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('shows a visited range immediately and replaces it after its new response arrives', async () => {
  let complete!: (response: Response) => void;
  const refreshed = new Promise<Response>((resolve) => { complete = resolve; });
  request.mockResolvedValueOnce(respond(ready([event('First week')])));
  request.mockResolvedValueOnce(respond(ready([event('Later week')])));
  request.mockReturnValueOnce(refreshed);
  await act(async () => root.render(<Range query={week} />));
  expect(host.textContent).toBe('First week');
  await act(async () => root.render(<Range query={later} />));
  expect(host.textContent).toBe('Later week');
  await act(async () => root.render(<Range query={week} />));
  expect(host.textContent).toBe('First week');
  await act(async () => complete(respond(ready([event('Updated week')]))));
  expect(host.textContent).toBe('Updated week');
});

it('keeps the last events when refresh fails and replaces only calendars that respond', async () => {
  request.mockResolvedValueOnce(respond(ready([event('Family trip'), event('School play', 'school')])));
  request.mockRejectedValueOnce(new Error('offline'));
  request.mockResolvedValueOnce(respond(ready([event('New family plan')], ['school'])));
  request.mockResolvedValueOnce(respond(ready([])));
  await act(async () => root.render(<Range query={week} />));
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(host.textContent).toBe('Family trip,School play (refresh failed)');
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(host.textContent).toBe('New family plan,School play');
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(host.textContent).toBe('');
});

it('shows a cached covering month while refreshing the visible week and stops when the app is hidden', async () => {
  const month = 'month=2026-12';
  request.mockResolvedValueOnce(respond(ready([event('Month appointment')])));
  request.mockRejectedValueOnce(new Error('offline'));
  await act(async () => root.render(<Range query={month} />));
  await act(async () => root.render(<Range query={week} fallbackKey={month} />));
  expect(host.textContent).toBe('Month appointment (refresh failed)');
  expect(request.mock.calls.map(([url]) => url)).toEqual([`/api/calendars?${month}`, `/api/calendars?${week}`]);
  await act(async () => root.render(<Range query={week} fallbackKey={month} active={false} />));
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(request).toHaveBeenCalledTimes(2);
});
