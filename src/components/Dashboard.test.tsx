// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultConfiguration } from '../domain/dashboard';
import { WallPageActivity } from '../lib/wallPageActivity';
import { useHomeAssistant } from '../modules/home/useHomeAssistant';
import { useSonos } from '../modules/sonos/useSonos';
import { useCalendar } from '../modules/today/useCalendar';
import { useMeals } from '../modules/meals/useMeals';
import { useWeather } from '../modules/weather/useWeather';
import { Dashboard } from './Dashboard';

const configuration = {
  ...defaultConfiguration,
  modules: defaultConfiguration.modules.map(module => ({
    ...module, enabled: ['home', 'sonos', 'time-weather', 'weather'].includes(module.id),
  })),
};

function Wall({ active }: { active: boolean }) {
  const home = useHomeAssistant(active);
  const sonos = useSonos(active);
  const weather = useWeather();
  return <WallPageActivity value={active}>
    <Dashboard configuration={configuration} home={home.snapshot} homeControls={home}
      sonos={sonos.dashboard} sonosControls={sonos} sonosFavorites={sonos.favorites}
      weather={weather} layoutLocked={false} onChange={() => {}} />
  </WallPageActivity>;
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const show = (active: boolean) => act(async () => root.render(<Wall active={active} />));
const request = vi.fn<typeof fetch>();
function connected(name: string) {
  request.mockImplementation(async url => {
    switch (url) {
      case '/api/weather': return Response.json({ status: 'ready', current: 12, high: 15, condition: 'sunny' });
      case '/api/home-assistant': return Response.json({ status: 'ready', readings: [],
        lights: [{ id: 'light.hall', name: name + ' light', on: true }] });
      case '/api/sonos?favorites': return Response.json({ status: 'ready', items: [] });
      case '/api/sonos': return Response.json({ status: 'ready', rooms: [], transport: 'PLAYING', title: name + ' song', artist: '' });
      default: throw new Error(String(url));
    }
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', request.mockReset());
  host = document.createElement('div');
  root = createRoot(host);
  connected('First');
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('keeps recent cards through a game and failed refresh, then recovers on the normal polls', async () => {
  await show(true);
  await show(false);
  request.mockClear().mockRejectedValue(new Error('offline'));
  await act(async () => vi.advanceTimersByTimeAsync(120_000));
  expect(request.mock.calls.map(([url]) => url)).toEqual(['/api/weather']);
  await show(true);
  expect(host.textContent).toContain('First light');
  expect(host.textContent).toContain('First song');
  expect(host.textContent).toContain('Sunny');
  expect(host.querySelectorAll('.module-stale')).toHaveLength(4);
  expect(host.querySelector('.home-light-toggle')?.getAttribute('aria-disabled')).toBe('true');
  connected('Second');
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(host.textContent).toContain('Second light');
  expect(host.textContent).toContain('Second song');
  expect(host.querySelector('.module-stale')).toBeNull();
  expect(host.querySelector('.home-light-toggle')?.getAttribute('aria-disabled')).toBe('false');
});

it('discards private data on denied access even if the following refresh fails', async () => {
  await show(true);
  await show(false);
  request.mockImplementation(async () => new Response(null, { status: 403 }));
  await show(true);
  expect(host.textContent).not.toContain('First');
  await show(false);
  request.mockRejectedValue(new Error('offline'));
  await show(true);
  expect(host.textContent).not.toContain('First');
  expect(host.querySelector('.module-stale')).toBeNull();
});

it('keeps cards loading through one failed read and renders the first successful retry', async () => {
  request.mockImplementation(async url => {
    if (url === '/api/weather') throw new Error('timeout');
    return Response.json({ status: url === '/api/home-assistant' ? 'offline' : 'unavailable' });
  });
  await show(true);
  expect(request).toHaveBeenCalledTimes(4);
  expect(host.querySelectorAll('[data-module-id]:has(.ui-skeleton)')).toHaveLength(4);
  expect(host.textContent).not.toContain('unavailable');
  connected('Recovered');
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(request).toHaveBeenCalledTimes(8);
  expect(host.textContent).toContain('Recovered light');
  expect(host.textContent).toContain('Recovered song');
  expect(host.textContent).toContain('Sunny');
  expect(host.querySelector('.ui-skeleton')).toBeNull();
});

function CalendarCards({ active = true }) {
  const snapshots = useCalendar('UTC', active, true, true);
  const meals = useMeals('UTC', active, { ...defaultConfiguration.moduleSettings.agenda,
    calendarPreferences: { family: { enabled: true, meals: true, color: '#456744' } } });
  return <Dashboard {...snapshots} meals={meals} configuration={{
    ...defaultConfiguration, regionalPreferences: { ...defaultConfiguration.regionalPreferences, timeZone: 'UTC' },
    modules: defaultConfiguration.modules.map(module => ({
      ...module, enabled: ['agenda', 'countdown', 'meals'].includes(module.id),
    })),
  }} layoutLocked={false} onChange={() => {}} />;
}

const calendars = [{ id: 'family', label: 'Family', color: '#456744' }];
const empty = { calendars, data: { status: 'ready', events: [] } };
const offline = { calendars, data: { ...empty.data, unavailable: ['family'] } };

it('shows a successful empty schedule while Countdown and Meals retry independently', async () => {
  vi.setSystemTime(new Date('2026-12-03T12:00:00Z'));
  request.mockImplementation(async url => {
    if (String(url).includes('upcoming=1')) return Response.json({ ...empty, upcoming: { status: 'offline' } });
    return Response.json(String(url).includes('meals=1') ? offline : empty);
  });
  await act(async () => root.render(<CalendarCards />));
  expect(host.textContent).toContain('No events today.');
  expect(host.querySelector('[aria-label="Loading upcoming events"]')).toBeTruthy();
  expect(host.querySelector('[aria-label="Loading meals"]')).toBeTruthy();
  expect(host.textContent).not.toContain('unavailable');
  const event = { id: 'family', calendar: 'family', title: 'Birthday dinner', startsAt: '2026-12-03T19:00:00Z' };
  request.mockImplementation(async url => Response.json(String(url).includes('meals=1')
    ? { calendars, data: { status: 'ready', events: [event] } }
    : { ...empty, upcoming: { status: 'ready', events: [{ ...event, title: 'Birthday party' }] } }));
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(request).toHaveBeenCalledTimes(5);
  expect(host.textContent).toContain('Birthday dinner');
  expect(host.textContent).toContain('Birthday party');
  expect(host.querySelector('.ui-skeleton')).toBeNull();
});

it('renders Countdown before a slow schedule and honors denied access without retrying', async () => {
  vi.setSystemTime(new Date('2026-12-03T12:00:00Z'));
  let resolveSchedule!: (response: Response) => void;
  const schedule = new Promise<Response>(resolve => { resolveSchedule = resolve; });
  request.mockImplementation(async url => {
    if (String(url).includes('week=1')) return schedule;
    if (String(url).includes('meals=1')) return new Response(null, { status: 403 });
    return Response.json({ ...empty, upcoming: { status: 'ready', events: [] } });
  });
  await act(async () => root.render(<CalendarCards />));
  expect(host.querySelector('[aria-label="Loading schedule"]')).toBeTruthy();
  expect(host.textContent).toContain('No countdown events');
  expect(host.textContent).toContain('Meals are available on the wall display.');
  await act(async () => resolveSchedule(new Response(null, { status: 403 })));
  expect(host.textContent).toContain('Upcoming events are available on the wall display.');
  expect(host.textContent).toContain('Schedule available on the wall display.');
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(request).toHaveBeenCalledTimes(3);
});

it('shows real failures after the retry and cancels pending retries when hidden', async () => {
  request.mockRejectedValue(new Error('timeout'));
  await act(async () => root.render(<CalendarCards />));
  expect(host.querySelectorAll('.ui-skeleton')).toHaveLength(3);
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(host.textContent).toContain('Upcoming events unavailable.');
  expect(host.textContent).toContain('Schedule unavailable.');
  expect(host.textContent).toContain('Meal plan unavailable.');
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(request).toHaveBeenCalledTimes(6);
  request.mockClear();
  await act(async () => root.render(<CalendarCards key="restart" />));
  await act(async () => root.render(<CalendarCards key="restart" active={false} />));
  await act(async () => vi.advanceTimersByTimeAsync(300_000));
  expect(request).toHaveBeenCalledTimes(3);
});

it('keeps one themed pet outside the grid and prioritizes live signals from visible modules', () => {
  vi.setSystemTime(new Date('2026-12-19T16:00:00Z'));
  function render(ids: string[], stale = false) {
    act(() => root.render(<Dashboard layoutLocked={false} onChange={() => {}} configuration={{
      ...defaultConfiguration,
      modules: defaultConfiguration.modules.map(module => ({ ...module, enabled: ids.includes(module.id) })),
    }} weather={{ status: 'ready', condition: 'rain', current: 8, high: 12,
      alerts: [{ id: 'alert', event: 'Storm warning', severity: 'Severe', endsAt: Date.now() + 60000 }] }}
      travel={{ eventId: 'trip', leaveBy: '2026-12-19T16:01:00Z', minutes: 15 }}
      calendar={{ calendars: [{ id: 'family', color: '#abc', label: 'Family' }], data: { status: 'ready', events: [
        { id: 'trip', title: 'Lunch', calendar: 'family', startsAt: '2026-12-19T16:16:00Z' },
      ] } }}
      countdown={{ calendars: [], data: { status: 'ready', events: [] }, upcoming: { status: 'ready', stale, events: [
        { id: 'party', title: 'Birthday party', dedicated: true, calendar: 'family', eventType: 'Birthday', startsAt: '2026-12-19T16:02:00Z' },
      ] } }} sonos={{ status: 'ready', rooms: [], title: 'Blue Hour', transport: 'PLAYING', artist: '' }} />));
  }
  const message = () => host.querySelector('.dashboard-companion')?.textContent;
  render(['agenda', 'weather', 'countdown', 'sonos']);
  expect(host.querySelectorAll('.dashboard-pet')).toHaveLength(1);
  expect(host.querySelector('.dashboard-grid .dashboard-pet')).toBeNull();
  expect(host.querySelector('.dashboard-pet')?.getAttribute('data-hat')).toBe('party');
  expect(message()).toBe('Storm warning');
  act(() => vi.advanceTimersByTime(60000));
  expect(message()).toBe('Leave now · Lunch');
  render(['countdown', 'sonos']);
  expect(message()).toBe('Coming up · Birthday party');
  act(() => vi.advanceTimersByTime(60000));
  expect(message()).toBe('Birthday party');
  render(['countdown', 'sonos'], true);
  expect(message()).toBe('Blue Hour');
  render(['sonos']);
  expect(host.querySelector('.dashboard-pet')?.hasAttribute('data-hat')).toBe(false);
  expect(message()).toBe('Blue Hour');
  expect(host.querySelector('.dashboard-pet')?.getAttribute('data-music')).toBe('true');
  render([]);
  expect(message()).toBe('Good morning');
});

it('uses the wall overlay for the pet independent of module count and removes it offscreen', () => {
  const overlayHost = document.createElement('div');
  function render(active: boolean, empty: boolean) {
    act(() => root.render(<WallPageActivity value={active}>
      <Dashboard wall overlayHost={overlayHost} layoutLocked={false} onChange={() => {}}
        configuration={empty ? { ...configuration, modules: [] } : configuration} />
    </WallPageActivity>));
  }
  render(true, true);
  const pet = overlayHost.querySelector('.dashboard-pet-button');
  expect(pet).not.toBeNull();
  render(true, false);
  expect(overlayHost.querySelector('.dashboard-pet-button')).toBe(pet);
  expect(host.querySelector('.dashboard-companion')).toBeNull();
  render(false, false);
  expect(overlayHost.querySelector('.dashboard-companion')).toBeNull();
});

it('prepares the briefing before a tap and shows hourly details without another model call', async () => {
  const original = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const openWeather = vi.fn();
  request.mockImplementation(async (_, init) => Response.json(init?.method === 'POST'
    ? { summary: [{ topic: 'rain', title: 'Puddle patrol', text: 'Take a raincoat.' }] } : { enabled: true }));
  vi.setSystemTime(new Date('2026-07-03T14:00:00Z'));
  try {
    await act(async () => root.render(<Dashboard configuration={configuration} prepareBriefing
      weather={{ status: 'ready', current: 20, high: 24, condition: 'rain',
        station: { hourly: [{ time: Date.now(), precipitation: 90 }] } }}
      onOpenWeather={openWeather} layoutLocked={false} onChange={() => {}} />));
    await act(async () => vi.advanceTimersByTimeAsync(3200));
    expect(request.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
    act(() => host.querySelector<HTMLButtonElement>('.dashboard-pet-message')!.click());
    expect(host.querySelector('.briefing-tips strong')?.textContent).toBe('Puddle patrol');
    expect(host.querySelector('dialog')?.textContent).toContain('Take a raincoat.');
    expect(host.querySelector('dialog')?.textContent).not.toContain('Gemini');
    expect(host.querySelector('.dashboard-pet-message .lucide-sparkles')).toBeNull();
    const action = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('.briefing-actions button')]
      .find(button => button.textContent === name)!;
    act(() => action('Details').click());
    expect(host.querySelector('.briefing-body')?.textContent).toContain('Forecast');
    act(() => action('Summary').click());
    expect(host.querySelector('.briefing-body')?.textContent).toContain('Puddle patrol');
    act(() => action('Hourly weather').click());
    const card = host.querySelector('.briefing-hours li[aria-current="time"]');
    expect(card?.querySelector('time')?.textContent).toBeTruthy();
    expect(card?.querySelector('[aria-label="90% chance of precipitation"]')?.textContent).toBe('90%');
    expect(card?.querySelector('strong')).toBeNull();
    act(() => action('Weather').click());
    expect(openWeather).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledTimes(2);
  } finally { HTMLDialogElement.prototype.showModal = original; }
});

it('prepares on the scheduled minute, skips routine weather changes and sends fresh data on a warning', async () => {
  request.mockImplementation(async (_, init) => Response.json(init?.method === 'POST'
    ? { summary: [{ topic: 'plan', title: 'All set', text: 'Prepared' }] } : { enabled: true }));
  vi.setSystemTime(new Date('2026-07-03T15:59:45Z'));
  const render = (current: number, severe = false) => act(async () => root.render(
    <Dashboard configuration={configuration} prepareBriefing layoutLocked={false} onChange={() => {}}
      weather={{ status: 'ready', current, high: 25, condition: 'cloudy',
        alerts: severe ? [{ id: '1', event: 'Storm warning', severity: 'Severe' }] : [] }} />));
  const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
  const posts = () => request.mock.calls.filter(([, init]) => init?.method === 'POST');
  await render(18);
  await advance(4000);
  expect(posts()).toHaveLength(1);
  await render(20);
  await advance(4000);
  expect(posts()).toHaveLength(1);
  await advance(7000);
  await advance(4000);
  expect(posts()).toHaveLength(2);
  expect(String(posts()[1][1]?.body)).toContain('68°F');
  await render(21, true);
  await advance(4000);
  expect(posts()).toHaveLength(3);
  expect(String(posts()[2][1]?.body)).toContain('Storm warning');
});
