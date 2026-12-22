import { expect, test, vi } from 'vitest';
import { createMockWallFetch } from './mockWallFetch';
import { defaultWallScenarios, readWallScenarios } from './wallScenarios';

const origin = 'http://localhost:5173';

test('combines validated scenarios and keeps API reads inside the mock wall', async () => {
  const forward = vi.fn(async () => new Response('asset'));
  const scenarios = readWallScenarios(new URLSearchParams('weather=alert&calendar=partial&home=offline&sonos=off&network=unknown'));
  const mock = createMockWallFetch(scenarios, origin, forward);
  expect(scenarios.network).toBe('instant');
  expect(await (await mock('/api/weather')).json()).toMatchObject({ status: 'ready', alerts: [{ severity: 'Severe' }] });
  expect(await (await mock('/api/calendars?week=1&upcoming=1')).json()).toMatchObject({
    data: { status: 'ready', unavailable: ['sports'] }, week: { unavailable: ['sports'] }, upcoming: { status: 'ready' },
  });
  expect(await (await mock('/api/home-assistant')).json()).toEqual({ status: 'offline' });
  expect(await (await mock('/api/sonos?config')).json()).toEqual({ enabled: false });
  expect((await mock('/api/restart', { method: 'POST' })).status).toBe(404);
  expect(forward).not.toHaveBeenCalled();
  expect(await (await mock('/src/main.tsx')).text()).toBe('asset');
});

test.each(['ready', 'package'] as const)('shows climate without light controls in the %s preview', async (home) => {
  const mock = createMockWallFetch({ ...defaultWallScenarios, home }, origin, vi.fn());
  expect(await (await mock('/api/home-assistant')).json()).toMatchObject({
    status: 'ready', readings: expect.arrayContaining([expect.objectContaining({ kind: 'thermostat' })]), lights: [],
  });
});

test('mock playback and layout edits stay in one preview session', async () => {
  const forward = vi.fn();
  const mock = createMockWallFetch(defaultWallScenarios, origin, forward);
  const other = createMockWallFetch(defaultWallScenarios, origin, forward);
  expect((await mock('/api/sonos?action=Pause', { method: 'POST' })).status).toBe(204);
  expect(await (await mock('/api/sonos')).json()).toMatchObject({ transport: 'PAUSED_PLAYBACK' });
  expect(await (await other('/api/sonos')).json()).toMatchObject({ transport: 'PLAYING' });

  const layout = await (await mock('/api/layout')).json();
  layout.configuration.wallAppearance = { theme: 'light', textSize: 'large' };
  const save = () => mock('/api/layout', { method: 'PUT', body: JSON.stringify(layout) });
  expect(await (await save()).json()).toMatchObject({ revision: 2 });
  expect((await save()).status).toBe(409);
  expect(await (await mock('/api/preferences')).json()).toMatchObject({ wallAppearance: layout.configuration.wallAppearance });
  expect(await (await other('/api/layout')).json()).toMatchObject({ revision: 1 });
  expect(forward).not.toHaveBeenCalled();
});

test('a slow mock request can be canceled before its response', async () => {
  const forward = vi.fn();
  const mock = createMockWallFetch({ ...defaultWallScenarios, network: 'slow' }, origin, forward);
  const controller = new AbortController();
  const result = mock('/api/weather', { signal: controller.signal });
  controller.abort();
  await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  expect(forward).not.toHaveBeenCalled();
});

test('previews the wall layout, due reminders and automatic track changes', async () => {
  vi.useFakeTimers();
  try {
    const mock = createMockWallFetch({ ...defaultWallScenarios, calendar: 'alerts', sonos: 'playlist' }, origin, vi.fn());
    const { configuration } = await (await mock('/api/layout')).json();
    expect(configuration.moduleSettings.sonos.layout).toBe('vinyl');
    expect(configuration.modules.filter((item: { enabled: boolean }) => item.enabled).map((item: { id: string }) => item.id))
      .toEqual(['time-weather', 'sonos', 'meals', 'agenda', 'home', 'countdown']);
    const now = new Date().toISOString();
    expect(await (await mock('/api/calendars?week=1')).json()).toMatchObject({
      data: { events: [{ alertAt: now }, { id: 'mock-trip' }] }, travelCalendars: ['sports'],
    });
    expect(await (await mock('/api/calendar-travel?event=mock-trip')).json()).toMatchObject({ leaveBy: now });
    const first = await (await mock('/api/sonos')).json();
    vi.advanceTimersByTime(12000);
    const second = await (await mock('/api/sonos')).json();
    expect(second.title).not.toBe(first.title);
    expect(second.artwork).not.toBe(first.artwork);
  } finally { vi.useRealTimers(); }
});

test('previews family thumbnails, initials and group events across calendar ranges', async () => {
  const forward = vi.fn();
  const mock = createMockWallFetch(readWallScenarios(new URLSearchParams('calendar=family')), origin, forward);
  for (const query of ['week=1', 'weekOf=2026-12-06', 'month=2026-12']) {
    const { data, week } = await (await mock('/api/calendars?' + query)).json();
    expect(data.events[0].family[0]).toMatchObject({ name: 'Maya', photo: expect.any(String) });
    expect(data.events[1].family).toEqual([{ name: 'Alex Kim' }]);
    expect(data.events[2].family).toHaveLength(3);
    if (query === 'week=1') expect(week.events[0].family).toEqual(data.events[0].family);
  }
  expect(forward).not.toHaveBeenCalled();
});
