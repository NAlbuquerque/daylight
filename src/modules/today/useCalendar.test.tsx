// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CalendarSnapshot } from './events';
import { defaultConfiguration } from '../../domain/dashboard';
import { CalendarApp } from '../calendar/CalendarApp';
import { useTravelEstimate } from './useTravelEstimate';
import { useCalendar, useCalendarSnapshot } from './useCalendar';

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

function deferredResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((complete) => { resolve = complete; });
  return { promise, resolve };
}

function Range({ query, active = true }: { query: string; active?: boolean }) {
  const result = useCalendarSnapshot(query, active);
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
  const { promise: refreshed, resolve: complete } = deferredResponse();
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

function Calendar({ active = true, agenda }: { active?: boolean; agenda?: CalendarSnapshot }) {
  return <CalendarApp preferences={{ ...defaultConfiguration.regionalPreferences, timeZone: 'UTC' }}
    settings={defaultConfiguration.moduleSettings.agenda} active={active} agenda={agenda} persistView={false} />;
}

function switchView(label: string) {
  const button = [...host.querySelectorAll('button')].find((button) => button.textContent === label)!;
  button.click();
}

it('uses the agenda and recent weeks during month loads and accepts a successful empty response', async () => {
  vi.setSystemTime(new Date('2026-12-02T12:00:00Z'));
  const agenda = { ...ready([]), week: { fromDate: '2026-12-03', events: [event('School trip')] } };
  const weekResponse = deferredResponse();
  const monthResponse = deferredResponse();
  request.mockReturnValueOnce(weekResponse.promise).mockReturnValueOnce(monthResponse.promise);
  await act(async () => root.render(<Calendar />));
  expect(host.querySelectorAll('.calendar-lane .ui-skeleton')).toHaveLength(3);
  expect(host.textContent).not.toContain('No events scheduled');
  await act(async () => root.render(<Calendar agenda={agenda} />));
  expect(host.textContent).toContain('School trip');
  expect(host.querySelector('.ui-skeleton')).toBeNull();
  await act(async () => weekResponse.resolve(respond(ready([event('Field trip')]))));
  await act(async () => switchView('Month'));
  expect(host.textContent).toContain('Field trip');
  expect(host.querySelectorAll('.calendar-month-day .ui-skeleton')).toHaveLength(23);
  await act(async () => monthResponse.resolve(respond(ready([]))));
  expect(host.querySelector('.ui-skeleton')).toBeNull();
  expect(host.textContent).not.toContain('Field trip');
  expect(host.textContent).toContain('No events scheduled.');
});

it('keeps a covering month when a week fails and stops polling while hidden', async () => {
  vi.setSystemTime(new Date('2026-12-02T12:00:00Z'));
  request.mockReturnValueOnce(new Promise(() => {}))
    .mockResolvedValueOnce(respond(ready([event('Month appointment')])))
    .mockRejectedValueOnce(new Error('offline'));
  await act(async () => root.render(<Calendar />));
  await act(async () => switchView('Month'));
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
  await act(async () => switchView('3 Days'));
  expect(host.textContent).toContain('Month appointment');
  expect(host.textContent).toContain('Calendar could not refresh');
  expect(host.textContent).not.toContain('No events scheduled');
  await act(async () => root.render(<Calendar active={false} />));
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(request).toHaveBeenCalledTimes(3);
});

it('clears cached ranges when wall access is denied', async () => {
  request.mockResolvedValueOnce(respond(ready([event('Private')])))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockReturnValueOnce(new Promise(() => {}));
  await act(async () => root.render(<Range query={week} />));
  await act(async () => root.render(<Range query={later} />));
  expect(host.textContent).toBe('wall-only');
  await act(async () => root.render(<Range query={week} />));
  expect(host.textContent).toBe('loading');
});

function Agenda({ includeWeek = true }: { includeWeek?: boolean }) {
  const { calendar: result, countdown } = useCalendar('UTC', true, true, includeWeek);
  return <output>{result?.data.status === 'ready' && result.data.events[0]?.title}
    {result?.week?.events[0]?.title}
    {countdown.upcoming?.status === 'ready' && countdown.upcoming.events[0]?.title}
    {result?.refreshFailed && ' (stale)'}</output>;
}

it('isolates dashboard queries and retries with the last successful schedule until midnight', async () => {
  vi.setSystemTime(new Date('2026-12-03T23:59:10Z'));
  request.mockResolvedValueOnce(respond({ ...ready([event('Today')]),
    week: { fromDate: '2026-12-04', events: [event('Tomorrow')] } }))
    .mockResolvedValueOnce(respond({ ...ready([]), upcoming: { status: 'ready', events: [event('Birthday')] } }))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(respond({ ...ready([]), upcoming: { status: 'offline' } }))
    .mockResolvedValueOnce(respond({ ...ready([], ['family']),
      week: { fromDate: '2026-12-04', events: [], unavailable: ['family'] } }))
    .mockReturnValue(new Promise(() => {}));
  await act(async () => root.render(<Agenda />));
  await act(async () => root.render(<Agenda includeWeek={false} />));
  expect(host.textContent).toBe('Birthday');
  expect(request).toHaveBeenCalledTimes(2);
  await act(async () => root.render(<Agenda />));
  expect(host.textContent).toBe('TodayTomorrowBirthday (stale)');
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(host.textContent).toBe('TodayTomorrowBirthday');
  await act(async () => vi.advanceTimersByTimeAsync(20_000));
  expect(host.textContent).toBe('');
  expect(request).toHaveBeenCalledTimes(7);
});

it('resumes the travel refresh schedule for the same event after a quick dashboard return', async () => {
  function Travel({ id }: { id?: string }) {
    const estimate = useTravelEstimate(id);
    return <output>{estimate?.minutes}</output>;
  }
  request.mockResolvedValueOnce(Response.json({ eventId: 'school', minutes: 12 }))
    .mockResolvedValueOnce(Response.json({ eventId: 'school', minutes: 15 }))
    .mockResolvedValueOnce(Response.json({ eventId: 'park', minutes: 5 }));
  await act(async () => root.render(<Travel id="school" />));
  await act(async () => root.render(<Travel />));
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  await act(async () => root.render(<Travel id="school" />));
  expect(request).toHaveBeenCalledTimes(1);
  expect(host.textContent).toBe('12');
  await act(async () => vi.advanceTimersByTimeAsync(570_000));
  expect(host.textContent).toBe('15');
  await act(async () => root.render(<Travel id="park" />));
  expect(host.textContent).toBe('5');
});

it('shows matching family photos and initials in timeline and month views', async () => {
  vi.setSystemTime(new Date('2026-12-02T12:00:00Z'));
  const photo = 'data:image/jpeg;base64,/9j/AAAA';
  const value = { ...ready([event('Trip')]), family: [
    { name: 'Jo', ids: ['Trip'], photo }, { name: 'Taylor Lee', ids: ['Trip'] },
  ] };
  request.mockImplementation(async () => respond(value));
  await act(async () => root.render(<Calendar />));
  expect(host.querySelector('.calendar-event')?.getAttribute('aria-label')).toContain('Jo, Taylor Lee');
  expect(host.querySelector('.family-face img')?.getAttribute('src')).toBe(photo);
  await act(async () => switchView('Month'));
  expect(host.querySelector('.calendar-month .family-faces')?.textContent).toBe('TL');
});
