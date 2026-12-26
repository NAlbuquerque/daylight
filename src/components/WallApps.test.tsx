// @vitest-environment jsdom
import { act, Profiler, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { onTestFinished, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appTransitions } from '../domain/wallAppearance';
import { defaultConfiguration } from '../domain/dashboard';
import { CalendarApp } from '../modules/calendar/CalendarApp';
import { HomeApp } from '../modules/home/HomeApp';
import type { HomeSnapshot } from '../modules/home/types';
import type { WeatherData } from '../modules/weather/forecast';
import { CountdownCounter } from '../modules/countdown/CountdownCounter';
import { Weather } from '../modules/weather/Weather';
import { TimeWeather } from '../modules/weather/TimeWeather';
import { Sonos, SonosCard } from '../modules/sonos/Sonos';
import { TensionSlider } from '../ui/TensionSlider';
import { LinerNotes } from '../modules/sonos/LinerNotes';
import { SonosQueue } from '../modules/sonos/SonosQueue';
import { Favorites } from '../modules/sonos/Favorites';
import { installDragScroll } from '../ui/dragScroll';
import { mealFixtures } from '../modules/meals/fixtures';
import { Dashboard } from './Dashboard';
import { DashboardModuleView } from './DashboardModuleView';
import * as plinko from '../domain/plinko';
import * as gameEffects from './ticTacToeEffects';
import { WallApps as Wall } from './WallApps';
import { AppTraySettings } from './AppTraySettings';
import { useAppTray, type WallApp } from './useAppTray';

function WallApps({ trayEdge, settings, ...props }: Omit<ComponentProps<typeof Wall>, 'tray'> & {
  trayEdge?: 'top' | 'bottom'; settings?: boolean;
}) {
  const tray = useAppTray();
  return <>
    <Wall {...props} tray={trayEdge ? { ...tray, edge: trayEdge } : tray} />
    {settings && <AppTraySettings tray={tray} />}
  </>;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  class LayoutObserver {
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', LayoutObserver);
  vi.stubGlobal('IntersectionObserver', LayoutObserver);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderApps(active: WallApp = 'dashboard', keepDockOpen = true, trayEdge: 'top' | 'bottom' = 'top',
  dashboard = <p>Dashboard sample</p>) {
  const onSwitch = vi.fn();
  act(() => root.render(
    <WallApps active={active} dashboard={dashboard} letterBoard={<p>Board sample</p>}
      onSwitch={onSwitch} onSettings={() => {}} keepDockOpen={keepDockOpen} trayEdge={trayEdge} />,
  ));
  const viewport = container.querySelector<HTMLDivElement>('.wall-app-viewport')!;
  const content = viewport.querySelector('[data-position="active"] p')!;
  return { viewport, content, onSwitch };
}

it('shows the selected dashboard devices and thermostat history above the full Home device list', () => {
  const snapshot: HomeSnapshot = { status: 'ready', readings: [
    { id: 'climate.hall', name: 'Hallway thermostat', room: 'Hallway', kind: 'thermostat', value: 20 },
    { id: 'climate.bedroom', name: 'Bedroom thermostat', room: 'Bedroom', kind: 'thermostat', value: 22, target: 23 },
  ], lights: [
    { id: 'light.hall', name: 'Hallway light', room: 'Hallway', on: false },
    { id: 'light.bedroom', name: 'Bedroom light', room: 'Bedroom', on: true },
    { id: 'light.entry', name: 'Entry light', room: 'Hallway', on: true },
  ] };
  const setLights = vi.fn(async () => {});
  const render = (showThermostatHistory: boolean) => act(() => root.render(
    <HomeApp snapshot={snapshot} preferences={defaultConfiguration.regionalPreferences}
      settings={{ readingId: 'climate.bedroom', lightIds: ['light.hall', 'light.bedroom'], showThermostatHistory }}
      thermostatHistory={{ end: Date.UTC(2026, 0, 1), temperatures: [21, 22] }}
      controls={{ pending: false, error: '', setLights }} />,
  ));
  render(true);
  const overview = container.querySelector('.home-app-overview')!;
  expect(overview.querySelector('h3')?.textContent).toBe('Bedroom thermostat');
  expect(overview.querySelector('.home-thermostat-plot input')).not.toBeNull();
  expect(container.querySelector('.home-app-grid')?.textContent).toContain('Hallway thermostat');
  expect(container.querySelector('.home-app-grid')?.textContent).toContain('Entry light');
  act(() => overview.querySelector<HTMLButtonElement>('[aria-label="Selected lights"]')!.click());
  expect(setLights).toHaveBeenCalledExactlyOnceWith(['light.hall', 'light.bedroom'], true);
  render(false);
  expect(overview.querySelector('.home-thermostat-trend')).toBeNull();
});

function touch(target: Element, type: string, x: number, y: number, time: number, pointerId = 1) {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
  Object.defineProperties(event, {
    pointerId: { value: pointerId },
    isPrimary: { value: pointerId === 1 },
    pointerType: { value: 'touch' },
    timeStamp: { value: time },
  });
  act(() => { target.dispatchEvent(event); });
}

it('keeps the selected favorite on the turntable when paused until Favorites is opened', async () => {
  const track = { status: 'ready' as const, transport: 'STOPPED', rooms: ['Kitchen'], title: 'Blue Hour', artist: '' };
  const play = vi.fn(async () => true);
  const send = vi.fn(async () => {});
  const render = (transport: string, layout: 'compact' | 'vinyl' = 'vinyl') => act(() => root.render(<SonosCard state={{ ...track, transport }} layout={layout}
    favorites={{ list: { status: 'ready', items: [{ id: 'blue', title: 'Blue Hour', playable: true }] }, play }}
    controls={{ pending: false, error: '', send }} />));
  const button = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  render('STOPPED');
  await act(async () => button('Play Blue Hour').click());
  expect(play).toHaveBeenCalledWith('blue');
  expect(container.querySelector('.sonos-favorite-loading')).not.toBeNull();
  render('TRANSITIONING');
  expect(container.querySelector('.sonos-favorite-loading')).not.toBeNull();
  expect(container.querySelector('.sonos-vinyl')).toBeNull();
  render('PLAYING');
  expect(container.querySelector('.sonos-favorite-loading')).toBeNull();
  expect(container.querySelector('.sonos-vinyl')).not.toBeNull();

  await act(async () => button('Pause').click());
  expect(send).toHaveBeenLastCalledWith('Pause');
  render('PAUSED_PLAYBACK');
  expect(container.querySelector('.sonos-vinyl')).not.toBeNull();
  expect(container.querySelector('.sonos-favorites-view')?.hasAttribute('inert')).toBe(true);
  const resume = container.querySelector<HTMLButtonElement>('.sonos-vinyl .sonos-play-toggle')!;
  expect(resume.getAttribute('aria-label')).toBe('Play');
  await act(async () => resume.click());
  expect(send).toHaveBeenLastCalledWith('Play');

  render('PAUSED_PLAYBACK', 'compact');
  expect(container.querySelector('.sonos-card')).not.toBeNull();
  expect(container.querySelector('.sonos-vinyl')).toBeNull();
  expect(container.querySelector('.sonos-favorites-view')?.hasAttribute('inert')).toBe(true);

  render('PAUSED_PLAYBACK', 'vinyl');
  expect(container.querySelector('.sonos-vinyl')).not.toBeNull();

  act(() => button('Browse Sonos Favorites').click());
  expect(container.querySelector('.sonos-now-playing:not([inert]) .sonos-vinyl')).toBeNull();
  expect(container.querySelector('.sonos-favorites-view')?.hasAttribute('inert')).toBe(false);
  expect(document.activeElement).toBe(button('Play Blue Hour'));
});

it('shows explicit Compact while idle and lets users visit Favorites and return', () => {
  const state = { status: 'ready' as const, transport: 'STOPPED', rooms: ['Kitchen'], title: 'Old track', artist: '' };
  const favorites = { list: { status: 'ready' as const, items: [{ id: 'blue', title: 'Blue Hour', playable: true }] }, play: vi.fn() };
  const render = (layout?: 'compact' | 'vinyl') => act(() => root.render(<SonosCard state={state} favorites={favorites} layout={layout} />));
  const button = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;

  render();
  expect(container.querySelector('.sonos-now-playing:not([inert]) .sonos-card')).toBeNull();

  render('compact');
  expect(container.querySelector('.sonos-card-title')?.textContent).toBe('Nothing playing');
  act(() => button('Browse Sonos Favorites').click());
  expect(container.querySelector('.sonos-now-playing:not([inert]) .sonos-card')).toBeNull();
  expect(container.querySelector('.sonos-favorites-view')?.hasAttribute('inert')).toBe(false);
  act(() => button('Back to Compact player').click());
  expect(container.querySelector('.sonos-card-title')?.textContent).toBe('Nothing playing');

  render('vinyl');
  expect(container.querySelector('.sonos-now-playing:not([inert]) .sonos-card')).toBeNull();
  expect(container.querySelector('.sonos-favorites-view')?.hasAttribute('inert')).toBe(false);
});

it.each(['compact', 'vinyl'] as const)('browses Favorites from the %s player without interrupting playback', async (layout) => {
  const oldTrack = { status: 'ready' as const, transport: 'PLAYING', rooms: ['Kitchen'], title: 'Old track', artist: '' };
  let finish!: (started: boolean) => void;
  const play = vi.fn(() => new Promise<boolean>((resolve) => { finish = resolve; }));
  const send = vi.fn();
  const favorites = { list: { status: 'ready' as const, items: [{ id: 'blue', title: 'Blue Hour', playable: true }] }, play };
  const render = (state = oldTrack) => act(() => root.render(<SonosCard state={state} layout={layout} favorites={favorites}
    controls={{ pending: false, error: '', send }} />));
  const button = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;

  render();
  act(() => button('Browse Sonos Favorites').click());
  expect(container.querySelector('.sonos-now-playing')?.hasAttribute('inert')).toBe(true);
  expect(send).not.toHaveBeenCalled();
  act(() => button(layout === 'compact' ? 'Back to Compact player' : 'Back to Vinyl player').click());
  expect(container.querySelector('.sonos-now-playing')?.hasAttribute('inert')).toBe(false);

  act(() => button('Browse Sonos Favorites').click());
  act(() => button('Play Blue Hour').click());
  expect(container.querySelector('.sonos-favorite-loading')).not.toBeNull();
  await act(async () => finish(true));
  expect(container.querySelector('.sonos-now-playing')?.hasAttribute('inert')).toBe(true);
  render({ ...oldTrack, title: 'Blue Hour' });
  expect(container.querySelector('.sonos-now-playing')?.hasAttribute('inert')).toBe(false);
  expect(container.querySelector('.sonos-favorite-loading')).toBeNull();
});

it('shows the selected sleeve loading in the full Sonos app and clears it when playback is reported', async () => {
  const first = { status: 'ready' as const, transport: 'PLAYING', rooms: ['Kitchen'], title: 'Old track', artist: '' };
  let finish!: (started: boolean) => void;
  const play = vi.fn(() => new Promise<boolean>((resolve) => { finish = resolve; }));
  const favorites = { list: { status: 'ready' as const, items: [{ id: 'blue', title: 'Blue Hour', playable: true }] }, play };
  const render = (state = first) => act(() => root.render(<Sonos state={state} favorites={favorites}
    pending={false} error="" send={vi.fn()} />));

  render();
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Play Blue Hour"]')!.click());
  expect(container.querySelector('.sonos-favorite-loading')).not.toBeNull();
  await act(async () => finish(true));
  expect(container.querySelector('.sonos-favorite-loading')).not.toBeNull();
  render({ ...first, transport: 'TRANSITIONING' });
  expect(container.querySelector('.sonos-favorite-loading')).not.toBeNull();
  render({ ...first, title: 'Blue Hour' });
  expect(container.querySelector('.sonos-favorite-loading')).toBeNull();
});

it('fills the Vinyl label while artwork is missing, loading, or unavailable', () => {
  const track = { status: 'ready' as const, transport: 'PAUSED_PLAYBACK', rooms: ['Kitchen'], title: 'Track', artist: 'Artist',
    trackKey: 'track', progress: { elapsed: 0, duration: 240 } };
  const render = (artwork?: string) => act(() => root.render(<SonosCard layout="vinyl" state={{ ...track, artwork }} />));
  const label = () => container.querySelector('.sonos-record-label')!;
  render();
  expect(label().textContent).toBe('No artwork');
  render('https://example.test/cover.jpg');
  expect(label().textContent).toBe('Loading artwork');
  act(() => { label().querySelector('img')!.dispatchEvent(new Event('load')); });
  expect(label().getAttribute('data-artwork-loaded')).toBe('true');
  expect(label().textContent).toBe('');
  render('https://example.test/missing.jpg');
  act(() => { label().querySelector('img')!.dispatchEvent(new Event('error')); });
  expect(label().textContent).toBe('Artwork unavailable');
});

it('keeps the same Vinyl record when pausing or resuming temporarily drops track details', () => {
  const track = { status: 'ready' as const, transport: 'PLAYING', rooms: ['Kitchen'], title: 'Track', artist: 'Artist',
    trackKey: 'track', progress: { elapsed: 20, duration: 240 }, artwork: 'https://example.test/cover.jpg' };
  const render = (changes: Partial<typeof track>) => act(() => root.render(<SonosCard layout="vinyl" state={{ ...track, ...changes }} />));
  const angle = () => container.querySelector<HTMLElement>('.sonos-vinyl-arm')?.style.getPropertyValue('--needle-angle');
  render({});
  expect(angle()).not.toBe('0deg');
  const disc = container.querySelector('.sonos-vinyl-disc');
  render({ transport: 'PAUSED_PLAYBACK', progress: undefined, artwork: undefined });
  expect(angle()).toBe('0deg');
  render({ transport: 'TRANSITIONING', trackKey: undefined, title: '', progress: undefined, artwork: undefined });
  expect(angle()).toBe('0deg');
  expect(container.querySelector('.sonos-vinyl-disc')).toBe(disc);
  expect(disc?.querySelector('img')?.getAttribute('src')).toBe(track.artwork);
  render({});
  expect(angle()).not.toBe('0deg');
  expect(container.querySelector('.sonos-vinyl-disc')).toBe(disc);
  expect(container.querySelector('.sonos-vinyl-out')).toBeNull();
  render({ trackKey: 'next-track', title: 'Next song' });
  expect(container.querySelector('.sonos-vinyl-out')).not.toBeNull();
  expect(angle()).toBe('0deg');
  act(() => container.querySelector('.sonos-vinyl-out')?.dispatchEvent(new Event('animationend', { bubbles: true })));
  expect(angle()).not.toBe('0deg');
  render({ transport: 'STOPPED' });
  expect(angle()).toBe('0deg');
});

it('swaps the Vinyl record once when an automatic track change settles', () => {
  const track = { status: 'ready' as const, transport: 'PLAYING', rooms: ['Kitchen'], title: 'First song', artist: 'Artist',
    trackKey: 'first', artwork: 'https://example.test/first.jpg' };
  const render = (changes: Partial<typeof track> = {}) => act(() => root.render(<SonosCard layout="vinyl" state={{ ...track, ...changes }} />));
  const disc = () => container.querySelector('.sonos-vinyl-disc:not(.sonos-vinyl-out)');
  const outgoing = () => container.querySelector('.sonos-vinyl-out');

  render();
  const firstDisc = disc();
  render({ transport: 'TRANSITIONING', trackKey: 'loading', title: '', artwork: undefined });
  expect(disc()).toBe(firstDisc);
  expect(outgoing()).toBeNull();

  render({ trackKey: undefined, title: 'Second song', artwork: undefined });
  const secondDisc = disc();
  expect(secondDisc).not.toBe(firstDisc);
  expect(outgoing()?.querySelector('img')?.getAttribute('src')).toBe(track.artwork);
  act(() => { outgoing()?.dispatchEvent(new Event('animationend', { bubbles: true })); });
  expect(outgoing()).toBeNull();

  render({ trackKey: 'second', title: 'Second song', artwork: 'https://example.test/second.jpg' });
  expect(disc()).toBe(secondDisc);
  expect(disc()?.querySelector('img')?.getAttribute('src')).toBe('https://example.test/second.jpg');
  expect(outgoing()).toBeNull();

  render({ trackKey: 'third', title: 'Third song' });
  expect(outgoing()).not.toBeNull();
});

it('keeps the Vinyl record through provisional URI and metadata updates for the same song', () => {
  const first = { status: 'ready' as const, transport: 'PLAYING', rooms: ['Kitchen'], title: 'First song', artist: 'First artist',
    trackKey: 'first', artwork: 'https://example.test/first.jpg' };
  const render = (changes: Partial<typeof first> = {}) => act(() => root.render(<SonosCard layout="vinyl" state={{ ...first, ...changes }} />));
  const disc = () => container.querySelector('.sonos-vinyl-disc:not(.sonos-vinyl-out)');
  const outgoing = () => container.querySelector('.sonos-vinyl-out');

  render();
  const firstDisc = disc();
  render({ trackKey: 'loading', title: '', artist: '', artwork: undefined });
  render({ trackKey: 'loading' });
  expect(disc()).toBe(firstDisc);
  expect(outgoing()).toBeNull();

  render({ trackKey: 'loading', title: 'Second song', artwork: undefined });
  const secondDisc = disc();
  const firstOutgoing = outgoing();
  expect(secondDisc).not.toBe(firstDisc);
  expect(firstOutgoing?.querySelector('img')?.getAttribute('src')).toBe(first.artwork);

  render({ trackKey: 'second', title: 'Second song', artist: 'Second artist', artwork: 'https://example.test/second.jpg' });
  expect(disc()).toBe(secondDisc);
  expect(outgoing()).toBe(firstOutgoing);
  act(() => { firstOutgoing?.dispatchEvent(new Event('animationend', { bubbles: true })); });

  render({ trackKey: 'second-refreshed', title: 'Second song', artist: 'Second artist' });
  expect(disc()).toBe(secondDisc);
  expect(outgoing()).toBeNull();

  render({ trackKey: 'second-refreshed', title: 'Third song', artist: 'Second artist' });
  expect(disc()).not.toBe(secondDisc);
  expect(outgoing()).not.toBeNull();
});

it('keeps Vinyl playback available while the record toggles track and volume controls', () => {
  const send = vi.fn(async () => {});
  const open = vi.fn();
  act(() => root.render(<SonosCard layout="vinyl" onOpen={open} state={{
    status: 'ready', transport: 'PLAYING', rooms: ['Kitchen'], title: 'Track', artist: 'Artist',
    volume: 45, muted: false,
  }} controls={{ send, pending: false, error: '' }} />));
  const button = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  const pause = button('Pause');
  act(() => pause.click());
  expect(send).toHaveBeenLastCalledWith('Pause');
  expect(button('Next track')).toBeNull();
  act(() => button('Show Sonos controls').click());
  expect(button('Pause')).toBe(pause);
  act(() => button('Previous track').click());
  expect(send).toHaveBeenLastCalledWith('Previous');
  act(() => button('Next track').click());
  expect(send).toHaveBeenLastCalledWith('Next');
  act(() => button('Mute group').click());
  expect(send).toHaveBeenLastCalledWith({ mute: true });
  const slider = container.querySelector<HTMLInputElement>('input[aria-label="Group volume"]')!;
  act(() => {
    slider.value = '51';
    slider.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(send).toHaveBeenLastCalledWith({ volume: 51 });
  act(() => button('Open Sonos app').click());
  expect(open).toHaveBeenCalledOnce();
  act(() => button('Hide Sonos controls').click());
  expect(container.contains(slider)).toBe(false);
  expect(button('Pause')).toBe(pause);
});

it('tracks the pointer outside a Sonos slider while scaling only horizontal volume changes', async () => {
  vi.stubGlobal('innerWidth', 1000);
  const send = vi.fn(async () => {});
  act(() => root.render(<SonosCard layout="compact" state={{
    status: 'ready', transport: 'PLAYING', rooms: ['Kitchen'], title: 'Track', artist: 'Artist', volume: 15,
  }} controls={{ send, pending: false, error: '' }} />));
  const slider = container.querySelector<HTMLInputElement>('[aria-label="Group volume"]')!;
  slider.setPointerCapture = vi.fn();
  slider.getBoundingClientRect = () => new DOMRect(0, 100, 200, 44);
  touch(slider, 'pointerdown', 190, 122, 0);
  touch(slider, 'pointerup', 190, 122, 10);
  expect(send).not.toHaveBeenCalled();

  touch(slider, 'pointerdown', 190, 122, 20);
  touch(slider, 'pointermove', 190, 20, 30);
  expect(slider.value).toBe('15');
  touch(slider, 'pointermove', 390, 20, 40);
  expect(slider.value).toBe('25');
  const guide = document.querySelector('.tension-guide')!;
  expect(guide.querySelector('circle')?.getAttribute('cx')).toBe('390');
  expect(guide.querySelector('circle')?.getAttribute('cy')).toBe('20');
  expect(guide.querySelector('line')?.getAttribute('y1')).toBe('122');
  touch(slider, 'pointercancel', 390, 20, 50);
  expect(slider.value).toBe('15');
  expect(guide.getAttribute('data-closing')).toBe('true');
  expect(send).not.toHaveBeenCalled();

  slider.getBoundingClientRect = () => new DOMRect(0, 100, 1000, 44);
  touch(slider, 'pointerdown', 190, 122, 60);
  touch(slider, 'pointermove', 390, 20, 70);
  expect(slider.value).toBe('35');
  expect(send).not.toHaveBeenCalled();
  await act(async () => touch(slider, 'pointerup', 390, 20, 80));
  expect(send).toHaveBeenCalledExactlyOnceWith({ volume: 35 });
});

it.each(['horizontal', 'vertical'] as const)('uses a deliberate cross-axis pull at the edge for a %s slider', (orientation) => {
  vi.stubGlobal('innerWidth', 1000);
  vi.stubGlobal('innerHeight', 1000);
  const commit = vi.fn();
  const preview = vi.fn();
  act(() => root.render(<TensionSlider orientation={orientation} label="Level" value={40} onPreview={preview} onCommit={commit} />));
  const slider = container.querySelector('input')!;
  slider.setPointerCapture = vi.fn();
  const vertical = orientation === 'vertical';
  slider.getBoundingClientRect = () => vertical ? new DOMRect(478, 400, 44, 200) : new DOMRect(400, 478, 200, 44);
  const point = (type: string, along: number, cross: number) =>
    touch(slider, type, vertical ? cross : along, vertical ? 1000 - along : cross, 0);
  point('pointerdown', 500, 500);
  point('pointermove', 980, 410);
  expect(preview).toHaveBeenLastCalledWith(64);
  point('pointermove', 980, 600);
  expect(preview).toHaveBeenLastCalledWith(71);
  point('pointermove', 980, 410);
  expect(preview).toHaveBeenLastCalledWith(64);
  point('pointermove', 980, 900);
  expect(preview).toHaveBeenLastCalledWith(100);
  expect(commit).not.toHaveBeenCalled();
  point('pointerup', 980, 900);
  expect(commit).toHaveBeenCalledExactlyOnceWith(100);
  point('pointerdown', 500, 500);
  point('pointermove', 20, 500);
  point('pointermove', 20, 10);
  point('pointerup', 20, 10);
  expect(commit).toHaveBeenLastCalledWith(0);
});

it('previews a Vinyl needle drag and sends one seek only when released', () => {
  const send = vi.fn(async () => {});
  act(() => root.render(<SonosCard layout="vinyl" state={{
    status: 'ready', transport: 'PAUSED_PLAYBACK', rooms: ['Kitchen'], title: 'Track', artist: 'Artist',
    trackKey: 'track', progress: { elapsed: 0, duration: 240 }, volume: 45,
  }} controls={{ send, pending: false, error: '' }} />));
  const deck = container.querySelector<HTMLDivElement>('.sonos-vinyl-deck')!;
  deck.querySelector<HTMLDivElement>('.sonos-vinyl-mechanism')!.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400);
  const needle = deck.querySelector<HTMLButtonElement>('[role="slider"]')!;
  needle.setPointerCapture = vi.fn();
  function point(type: string, angle: number) {
    const radians = angle * Math.PI / 180;
    touch(needle, type, 326.8 - 248 * Math.sin(radians), 96 + 248 * Math.cos(radians), 0);
  }
  expect(deck.querySelector('.sonos-vinyl-reveal')?.getAttribute('aria-expanded')).toBe('false');
  point('pointerdown', 0);
  point('pointerup', 0);
  expect(send).not.toHaveBeenCalled();
  point('pointerdown', 0);
  point('pointermove', 31.5);
  expect(deck.querySelector('output')?.textContent).toBe('2:00');
  expect(send).not.toHaveBeenCalled();
  point('pointercancel', 31.5);
  expect(deck.querySelector('output')).toBeNull();
  expect(send).not.toHaveBeenCalled();
  point('pointerdown', 0);
  point('pointermove', 31.5);
  point('pointerup', 31.5);
  expect(send).toHaveBeenCalledExactlyOnceWith({ seek: 120, trackKey: 'track' });
  expect(needle.getAttribute('aria-valuenow')).toBe('50');
  expect(deck.dataset.seekPending).toBe('true');
  point('pointerdown', 0);
  point('pointermove', 41);
  expect(deck.querySelector('output')?.textContent).toBe('3:55');
  point('pointerup', 41);
  expect(send).toHaveBeenLastCalledWith({ seek: 235, trackKey: 'track' });
});

it('parks a Vinyl arm on drop, pauses once, and lets it seek back onto the record', () => {
  const send = vi.fn(async () => {});
  function render(transport: 'PLAYING' | 'PAUSED_PLAYBACK') {
    act(() => root.render(<SonosCard layout="vinyl" state={{
      status: 'ready', transport, rooms: ['Kitchen'], title: 'Track', artist: 'Artist',
      trackKey: 'track', progress: { elapsed: 120, duration: 240 },
    }} controls={{ send, pending: false, error: '' }} />));
  }
  render('PLAYING');
  const deck = container.querySelector<HTMLDivElement>('.sonos-vinyl-deck')!;
  const arm = deck.querySelector<HTMLDivElement>('.sonos-vinyl-arm')!;
  deck.querySelector<HTMLDivElement>('.sonos-vinyl-mechanism')!.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400);
  const needle = deck.querySelector<HTMLButtonElement>('[role="slider"]')!;
  needle.setPointerCapture = vi.fn();
  function point(type: string, angle: number) {
    const radians = angle * Math.PI / 180;
    touch(needle, type, 326.8 - 248 * Math.sin(radians), 96 + 248 * Math.cos(radians), 0);
  }

  point('pointerdown', 31.5);
  point('pointermove', 3);
  expect(deck.querySelector('output')?.textContent).toBe('Arm rest');
  expect(arm.style.getPropertyValue('--needle-angle')).toBe('0deg');
  expect(send).not.toHaveBeenCalled();
  point('pointercancel', 3);
  expect(arm.style.getPropertyValue('--needle-angle')).toBe('31.5deg');

  point('pointerdown', 31.5);
  point('pointermove', 3);
  point('pointerup', 3);
  expect(send).toHaveBeenCalledExactlyOnceWith('Pause');
  expect(deck.dataset.playing).toBe('false');
  render('PAUSED_PLAYBACK');
  expect(needle.getAttribute('aria-valuetext')).toBe('Arm rest');
  expect(arm.style.getPropertyValue('--needle-angle')).toBe('0deg');
  expect(deck.dataset.parked).toBe('false');

  point('pointerdown', 0);
  point('pointermove', 22);
  point('pointerup', 22);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenLastCalledWith({ seek: 0, trackKey: 'track' });
  expect(arm.style.getPropertyValue('--needle-angle')).toBe('0deg');
  expect(deck.dataset.playing).toBe('false');
});

it('uses local album details unless enabled, and drops credits when the next lookup fails', async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ year: '1965', musician: 'Ron Carter', instrument: 'bass', credits: ['Produced by Teo Macero'] }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', request);
  const render = (trackKey: string, notesAvailable = false) => act(async () => {
    root.render(<Sonos pending={false} send={vi.fn()} error="" state={{ status: 'ready', rooms: [], transport: 'PLAYING', title: 'Song', artist: 'Artist',
      playbackContext: { album: 'Album' }, trackKey, notesAvailable }} />);
  });
  await render('a');
  expect(container.textContent).toContain('Album');
  expect(request).not.toHaveBeenCalled();
  await render('a', true);
  expect(container.textContent).toContain('Ron Carter plays bass');
  expect(container.textContent).toContain('Produced by Teo Macero');
  expect(container.textContent).toContain('First released in 1965');
  expect(container.querySelector('.sonos-notes')?.textContent).not.toContain('MusicBrainz');
  expect(container.textContent).toContain('Album');
  await render('b', true);
  expect(container.textContent).not.toContain('Produced by Teo Macero');
  expect(container.textContent).toContain('Album');
  expect(container.textContent).not.toContain('Ron Carter');
  expect(request).toHaveBeenCalledTimes(2);
});

it('labels generated liner notes separately from MusicBrainz credits', async () => {
  const note = 'Stuart Matthewman plays tenor saxophone.';
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ note, article: 'Your Love Is King' })));
  await act(async () => {
    root.render(<Sonos pending={false} send={vi.fn()} error="" state={{ status: 'ready', rooms: [], transport: 'PLAYING', title: 'Your Love Is King',
      artist: 'Sade', playbackContext: { album: 'The Best of Sade' }, trackKey: 'sade', notesAvailable: true }} />);
  });
  expect(container.textContent).toContain(note);
  expect(container.textContent).toContain('Gemini · Wikipedia');
  expect(container.textContent).not.toContain('MusicBrainz');
});

it('retries liner notes only for the current track and features a year without credits', async () => {
  vi.useFakeTimers();
  try {
    const request = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ year: '1976' }));
    vi.stubGlobal('fetch', request);
    const render = (trackKey: string) => act(async () => {
      root.render(<Sonos pending={false} send={vi.fn()} error="" state={{ status: 'ready', rooms: [], transport: 'PLAYING', title: 'Dancing Queen',
        artist: 'ABBA', playbackContext: { album: 'Gold' }, trackKey, notesAvailable: true }} />);
    });
    await render('a');
    await render('b');
    expect(container.textContent).toContain('Gold');
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(request.mock.calls.map(([url]) => url)).toEqual(['/api/sonos?notes=a', '/api/sonos?notes=b', '/api/sonos?notes=b']);
    expect(container.textContent).toContain('Dancing Queen was first released in 1976.');
  } finally { vi.useRealTimers(); }
});

it.each([true, false])('hides artist shortcuts and selects the first playable favorite (crate %s)', crate => {
  const items = [{ id: 'a', title: 'Artist', playable: false }, { id: 'b', title: 'Album', playable: true }];
  const play = vi.fn();
  act(() => root.render(<Favorites crate={crate} pending={false} list={{ status: 'ready', items }} onPlay={play} />));
  const covers = container.querySelectorAll<HTMLButtonElement>('.sonos-favorite');
  expect(covers).toHaveLength(1);
  act(() => covers[0].click());
  expect(play).toHaveBeenCalledWith(items[1], covers[0]);
});

it('keeps favorites edits local until Apply and blocks a stale revision', () => {
  const apply = vi.fn();
  const items = ['Jazz', 'Blues'].map(id => ({ id, title: id, playable: true }));
  const render = (revision: number) => act(() => root.render(<Favorites crate pending={false} list={{ status: 'ready', items }}
    onPlay={vi.fn()} library={{ revision, locked: false, apply }} />));
  const action = (label: string) => [...container.querySelectorAll('button')].find(b => b.textContent === label)!;
  render(1);
  act(() => action('Arrange').click());
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Move Blues up"]')!.click());
  expect(container.querySelector('.sonos-sort-title')?.textContent).toBe('Blues');
  expect(apply).not.toHaveBeenCalled();
  render(2);
  expect(action('Apply').disabled).toBe(true);
  act(() => action('Cancel').click());
  act(() => action('Arrange').click());
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Pin Blues"]')!.click());
  act(() => action('Apply').click());
  expect(apply).toHaveBeenCalledWith({ order: ['Blues', 'Jazz'], pinned: ['Blues'], collections: [] }, expect.any(Function));
});

it('toggles shuffle for supported queues and avoids predicting the next shuffled track', async () => {
  const send = vi.fn(async () => {});
  const render = async (shuffle?: boolean) => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      status: 'ready', shuffle, current: 1, total: 2, tracks: [{ number: 2, key: '2', title: 'Track two' }],
    })));
    await act(async () => root.render(<SonosQueue target="kitchen" trackKey={String(shuffle)} pending={false} send={send} />));
  };
  const toggle = () => container.querySelector<HTMLButtonElement>('[aria-label="Shuffle"]');
  await render(false);
  expect(toggle()?.getAttribute('aria-pressed')).toBe('false');
  act(() => toggle()!.click());
  expect(send).toHaveBeenCalledWith({ shuffle: true });
  await render(true);
  expect(toggle()?.getAttribute('aria-pressed')).toBe('true');
  expect(container.textContent).not.toContain('Up next');
  await render();
  expect(toggle()).toBeNull();
});

it('keeps liner notes visible as the queue changes and expands', async () => {
  const queue = { status: 'ready', total: 1, tracks: [{ number: 1, key: '1', title: 'Song' }] };
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ status: 'unsupported' }))
    .mockResolvedValueOnce(Response.json({ status: 'ready', total: 0, tracks: [] }))
    .mockResolvedValueOnce(Response.json({ status: 'unavailable' }))
    .mockImplementation(async () => Response.json(queue)));
  const render = (trackKey: string) => act(async () => {
    root.render(<SonosQueue target="kitchen" trackKey={trackKey} pending={false} send={vi.fn()}
      track={{ status: 'ready', rooms: [], transport: 'PLAYING', title: 'Song', artist: 'Sade', trackKey }} />);
  });
  const notes = () => container.querySelector('[aria-label="Liner notes"]')?.textContent;
  for (const key of ['radio', 'empty']) {
    await render(key);
    expect(container.querySelector('[aria-label="Sonos queue"]')).toBeNull();
    expect(notes()).toContain('Sade');
  }
  await render('offline');
  expect(notes()).toContain('Sade');
  await render('queued');
  expect(notes()).toContain('Sade');
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-expanded="false"]')!.click());
  expect(container.textContent).toContain('Collapse');
  expect(notes()).toContain('Sade');
});

it('hides the entire Sonos queue for radio and restores it for queued playback', async () => {
  const empty = { status: 'ready', total: 0, tracks: [] };
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json(empty))
    .mockResolvedValueOnce(Response.json({ status: 'unsupported' }))
    .mockResolvedValueOnce(Response.json(empty)));
  const render = (trackKey: string) => act(async () => {
    root.render(<SonosQueue target="kitchen" trackKey={trackKey} pending={false} send={vi.fn()} />);
  });

  await render('queue');
  expect(container.textContent).toContain('The queue is empty.');
  await render('radio');
  expect(container.childElementCount).toBe(0);
  await render('queue');
  expect(container.textContent).toContain('The queue is empty.');
});

it('keeps the Sonos queue mounted until the replacement layout is ready', async () => {
  const tracks = [1, 2].map(number => ({ number, key: String(number), title: 'Song ' + number }));
  const response = () => Response.json({ status: 'ready', current: 1, total: 2, tracks });
  let finish!: (response: Response) => void;
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response())
    .mockImplementation(() => new Promise<Response>(resolve => { finish = resolve; })));
  await act(async () => root.render(<SonosQueue target="kitchen" pending={false} send={vi.fn()} />));
  const toggle = () => container.querySelector<HTMLButtonElement>('.sonos-queue-actions [aria-expanded]')!;
  for (const expanded of [false, true]) {
    const list = container.querySelector('ol')!;
    expect(list.textContent).toContain('Song 2');
    await act(async () => toggle().click());
    expect(container.querySelector('ol')).toBe(list);
    expect(toggle().getAttribute('aria-expanded')).toBe(String(expanded));
    expect(list.querySelector('button')!.disabled).toBe(true);
    await act(async () => finish(response()));
    expect(toggle().getAttribute('aria-expanded')).toBe(String(!expanded));
    expect(container.querySelector('ol button:disabled')).toBeNull();
  }
});

it('follows the playing queue track across pages and lets the user return after browsing', async () => {
  let current = 38;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const params = new URL(url, 'http://localhost').searchParams;
    const request = params.get('queue');
    const count = Number(params.get('count'));
    const start = request === 'nearby' ? Math.max(0, current - 2)
      : request === 'current' ? Math.floor((current - 1) / count) * count : Number(request);
    const tracks = Array.from({ length: Math.min(count, 75 - start) }, (_, index) => {
      const number = start + index + 1;
      return { number, key: String(number), title: `Track ${number}` };
    });
    return Response.json({ status: 'ready', current, total: 75, tracks });
  }));
  const send = vi.fn(async () => {});
  const render = (trackKey: string) => act(async () => {
    root.render(<SonosQueue target="kitchen" trackKey={trackKey} pending={false} send={send} />);
  });
  const page = () => container.querySelector('ol')?.start;
  const playing = () => container.querySelector('[aria-current="true"]')?.textContent;

  await render('track-38');
  expect(page()).toBe(39);
  expect(playing()).toBeUndefined();
  expect(container.textContent).toContain('Track 43');
  expect(container.querySelectorAll('ol li')).toHaveLength(5);
  expect(container.textContent).toContain('Track 38 of 75');

  await act(async () => container.querySelector<HTMLButtonElement>('[aria-expanded="false"]')!.click());
  expect(page()).toBe(31);

  current = 64;
  await render('track-64');
  expect(page()).toBe(61);
  expect(playing()).toContain('Track 64');

  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Previous queue page"]')!.click());
  expect(page()).toBe(31);
  current = 65;
  await render('track-65');
  expect(page()).toBe(31);

  await act(async () => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Show current track')!.click());
  expect(page()).toBe(61);
  expect(playing()).toContain('Track 65');
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-expanded="true"]')!.click());
  expect(page()).toBe(66);
  expect(container.querySelectorAll('ol li')).toHaveLength(5);
  current = 75;
  await render('track-75');
  expect(container.textContent).toContain('End of queue.');
  expect(container.querySelector('ol')).toBeNull();
});

describe('wall app gestures', () => {
  beforeEach(() => {
    // Give the Sonos gallery measurable slides in jsdom, which has no layout engine.
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) {
      return this.matches('.sonos-favorites-track') ? this.parentElement : null;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.matches('.sonos-favorites-track')) return 500;
      if (this.matches('.sonos-favorites-slide')) return 230;
      return 0;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      const width = this.matches('.sonos-favorites-slide') ? 230 : 0;
      return width ? width * Array.from(this.parentElement!.children).indexOf(this) : 0;
    });
  });

  function drag(target: Element, moves: [number, number][], interval = 65) {
    const dispatch = (type: string, coordinates: [number, number], timestamp: number) => {
      const [clientX, clientY] = coordinates;
      const event = new TouchEvent(type, {
        bubbles: true,
        cancelable: true,
        touches: type === 'touchend' ? [] : [{ clientX, clientY } as Touch],
      });
      Object.defineProperty(event, 'timeStamp', { value: timestamp });
      target.dispatchEvent(event);
    };
    act(() => {
      dispatch('touchstart', moves[0], 0);
      moves.slice(1).forEach((move, index) => dispatch('touchmove', move, (index + 1) * interval));
      dispatch('touchend', moves.at(-1)!, moves.length * interval);
    });
  }

  it.each([['dashboard', -1], ['letter-board', 1]] as const)(
    'keeps %s active on horizontal touch gestures', (active, direction) => {
      const { content, onSwitch } = renderApps(active);
      drag(content, [[350, 100], [350 + 80 * direction, 122], [350 + 220 * direction, 126]]);
      expect(onSwitch).not.toHaveBeenCalled();
    },
  );

  it.each([
    { x: 220, y: 25, scrollTop: 0 },
    { x: 100, y: 220, scrollTop: 220 },
  ])('routes mouse-emulating touch by direction ($x, $y)', ({ x, y, scrollTop }) => {
    const { content, onSwitch } = renderApps();
    const page = content.closest<HTMLElement>('.wall-app-page')!;
    page.style.overflowY = 'auto';
    Object.defineProperties(page, {
      scrollHeight: { value: 900 },
      clientHeight: { value: 400 },
    });
    const cleanup = installDragScroll(document);
    let timeStamp = 0;
    function dispatch(action: string, fraction: number) {
      timeStamp += 65;
      const init = { bubbles: true, cancelable: true, buttons: action === 'up' ? 0 : 1, clientX: 500 - x * fraction, clientY: 300 - y * fraction };
      const pointer = new MouseEvent('pointer' + action, init);
      Object.assign(pointer, { isPrimary: true, pointerId: 1, pointerType: 'mouse' });
      const mouse = new MouseEvent('mouse' + action, init);
      Object.defineProperty(pointer, 'timeStamp', { value: timeStamp });
      Object.defineProperty(mouse, 'timeStamp', { value: timeStamp });
      content.dispatchEvent(pointer);
      content.dispatchEvent(mouse);
    }
    try {
      act(() => {
        dispatch('down', 0);
        dispatch('move', 0.5);
        dispatch('move', 1);
        dispatch('up', 1);
      });
      expect(page.scrollTop).toBe(scrollTop);
      expect(onSwitch).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it('keeps vertical scroll gestures and form interactions in the current app', () => {
    const { viewport, content, onSwitch } = renderApps('dashboard', true, 'top', <><p>Dashboard</p><input aria-label="Edit a field" /></>);
    drag(content, [[500, 100], [495, 145], [420, 280]]);
    drag(viewport.querySelector('input')!, [[500, 100], [420, 103], [280, 106]]);
    expect(onSwitch).not.toHaveBeenCalled();
  });

  it('leaves event buttons available after a horizontal gesture', () => {
    const onClick = vi.fn();
    const { viewport, onSwitch } = renderApps('dashboard', true, 'top', <><p>Dashboard</p><button onClick={onClick}>Event</button></>);
    const button = viewport.querySelector('button')!;
    drag(button, [[500, 100], [420, 104], [280, 107]]);
    act(() => button.click());
    expect(onSwitch).not.toHaveBeenCalled();
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('throws the full-width crate past several sleeves and plays a visible album directly', () => {
    const play = vi.fn();
    const items = Array.from({ length: 11 }, (_, index) => ({
      id: String(index), title: `Record ${index}`, playable: true,
    }));
    const { viewport, onSwitch } = renderApps('dashboard', true, 'top',
      <Favorites crate pending={false} onPlay={play} list={{ status: 'ready', items }} />);
    const covers = Array.from(viewport.querySelectorAll<HTMLButtonElement>('.sonos-favorite'));
    const columns = Array.from(viewport.querySelectorAll('.sonos-favorites-slide'), (column) => column.children.length);
    expect(columns).toEqual([2, 2, 2, 2, 2, 1]);
    drag(covers[1], [[480, 200], [400, 203], [275, 206]], 25);
    expect(covers.findIndex((cover) => cover.getAttribute('aria-current') === 'true')).toBeGreaterThan(1);
    expect(onSwitch).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();

    act(() => {
      // Start a separate tap after Embla suppresses the drag's synthetic click.
      covers[5].click();
      covers[5].click();
    });
    expect(play).toHaveBeenCalledExactlyOnceWith(items[5], covers[5]);
  });

  it('keeps swipes in the vinyl gallery, even at the last sleeve', () => {
    const play = vi.fn();
    const { viewport, content, onSwitch } = renderApps('dashboard', true, 'top', <><p>Dashboard</p>
      <Favorites pending={false} onPlay={play} list={{ status: 'ready', items: [
        { id: 'first', title: 'First record', playable: true }, { id: 'second', title: 'Second record', playable: true },
      ] }} />
    </>);
    const target = () => viewport.querySelector<HTMLButtonElement>('.sonos-favorite[aria-current="true"]')!;
    const swipe: [number, number][] = [[500, 100], [420, 104], [280, 107]];
    drag(target(), swipe);
    expect(target().getAttribute('aria-label')).toBe('Play Second record');
    drag(target(), swipe);
    expect(target().getAttribute('aria-label')).toBe('Play Second record');
    expect(onSwitch).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();

    drag(content, swipe);
    expect(onSwitch).not.toHaveBeenCalled();
  });
});

it.each(appTransitions)('switches from the tray with the %s style', (transition) => {
  const render = (active: WallApp) => {
    root.render(<WallApps active={active} transition={transition}
      dashboard={<p>Dashboard</p>} letterBoard={<p>Board</p>}
      onSwitch={render} onSettings={() => {}} keepDockOpen />);
  };
  act(() => render('dashboard'));
  const viewport = container.querySelector('.wall-app-viewport')!;
  expect(viewport.getAttribute('data-transition')).toBe(transition);
  expect(viewport.querySelector('[data-fade]')).toBeNull();
  const tray = container.querySelector('[aria-label="App Tray"]')!;
  const board = Array.from(tray.querySelectorAll('button')).find((button) => button.textContent === 'Letter Board')!;
  act(() => board.click());
  expect(board.getAttribute('aria-current')).toBe('page');
  const active = viewport.querySelector('[data-position="active"]')!;
  expect(active.textContent).toBe('Board');
  expect(active.getAttribute('data-fade')).toBe(transition === 'instant' ? null : 'incoming');
  expect(viewport.querySelector('[inert]')?.textContent).toBe('Dashboard');
});

describe('Dashboard shortcut', () => {
  it('returns to Dashboard and disappears after ten seconds on an app', () => {
    vi.useFakeTimers();
    try {
      const { onSwitch } = renderApps('letter-board');
      const shortcut = () => container.querySelector<HTMLButtonElement>('.wall-dashboard-shortcut');
      act(() => { vi.advanceTimersByTime(9_999); });
      act(() => { shortcut()?.click(); });
      expect(onSwitch).toHaveBeenCalledExactlyOnceWith('dashboard');
      act(() => { vi.advanceTimersByTime(1); });
      expect(shortcut()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('dock dismissal', () => {
  it.each([false, true])('dismisses on canvas touch when the tray is unpinned (pinned: %s)', (pinned) => {
    const { content } = renderApps('dashboard', pinned);
    const tray = container.querySelector('.wall-dock-controls')!;
    touch(content, 'pointerdown', 170, 100, 0);
    expect(tray.hasAttribute('inert')).toBe(!pinned);
  });

  it('keeps the tray open when touching a dashboard overlay outside the canvas', () => {
    const overlay = document.createElement('div');
    container.append(overlay);
    renderApps('dashboard', false, 'top', <p>Dashboard sample{createPortal(<button>Apply</button>, overlay)}</p>);

    touch(overlay.querySelector('button')!, 'pointerdown', 170, 100, 0);

    expect(container.querySelector('.wall-dock-controls')?.hasAttribute('inert')).toBe(false);
  });

  it.each(['top', 'bottom'] as const)('dismisses toward the %s edge and opens from its handle', (edge) => {
    const { onSwitch } = renderApps('dashboard', false, edge);
    const direction = edge === 'top' ? -1 : 1;
    const dock = container.querySelector<HTMLDivElement>('.wall-dock-controls')!;
    const appButton = dock.querySelector('button')!;
    Object.defineProperty(dock, 'setPointerCapture', { value: vi.fn() });

    touch(appButton, 'pointerdown', 110, 100, 0);
    touch(appButton, 'pointermove', 112, 100 + 11 * direction, 50);
    expect(dock.setPointerCapture).toHaveBeenCalledWith(1);
    touch(appButton, 'lostpointercapture', 112, 111, 50);
    touch(dock, 'pointerup', 115, 100 + 35 * direction, 200);
    expect(dock.hasAttribute('inert')).toBe(true);
    expect(onSwitch).not.toHaveBeenCalled();

    const lip = container.querySelector<HTMLButtonElement>('.wall-dock-lip')!;
    act(() => { lip.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
    expect(dock.hasAttribute('inert')).toBe(false);
  });

  it.each(['top', 'bottom'] as const)('reveals a hidden dock on an inward swipe from the %s handle', (edge) => {
    vi.useFakeTimers();
    try {
      renderApps('letter-board', false, edge);
      const start = edge === 'top' ? 0 : 700;
      const inward = edge === 'top' ? 1 : -1;
      const dock = container.querySelector('.wall-dock-controls')!;
      const lip = container.querySelector<HTMLButtonElement>('.wall-dock-lip')!;
      Object.defineProperty(lip, 'setPointerCapture', { value: vi.fn() });
      act(() => { vi.advanceTimersByTime(10_000); });
      expect(dock.hasAttribute('inert')).toBe(true);

      touch(lip, 'pointerdown', 35, start, 0);
      touch(lip, 'pointermove', 35, start + 10 * inward, 60);
      touch(lip, 'pointerup', 36, start + 18 * inward, 110);
      act(() => { lip.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
      expect(dock.hasAttribute('inert')).toBe(true);

      touch(lip, 'pointerdown', 35, start, 200);
      touch(lip, 'pointermove', 36, start + 20 * inward, 260);
      touch(lip, 'pointerup', 36, start + 40 * inward, 320);
      expect(dock.hasAttribute('inert')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the dock expanded when it is pinned', () => {
    renderApps();
    const dock = container.querySelector<HTMLDivElement>('.wall-dock-controls')!;
    Object.defineProperty(dock, 'setPointerCapture', { value: vi.fn() });

    touch(dock, 'pointerdown', 110, 100, 0);
    touch(dock, 'pointermove', 110, 140, 100);
    touch(dock, 'pointerup', 110, 140, 150);
    expect(dock.setPointerCapture).not.toHaveBeenCalled();
    expect(dock.hasAttribute('inert')).toBe(false);
  });
});

it('uses the selected month for Americana and removes the artwork for None', () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-06T12:00:00-05:00'));
  const renderCalendar = (headerTheme?: 'americana' | 'none') => act(() => root.render(
    <CalendarApp active={false} preferences={defaultConfiguration.regionalPreferences}
      settings={{ ...defaultConfiguration.moduleSettings.agenda, headerTheme }} />,
  ));
  const image = () => container.querySelector<HTMLElement>('.calendar-header')!.style.backgroundImage;
  renderCalendar();
  expect(image()).toContain('americana-12');
  act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Month')!.click());
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Next month"]')!.click());
  expect(image()).toContain('americana-1.');
  renderCalendar('none');
  expect(image()).toBe('');
  renderCalendar('americana');
  expect(image()).toContain('americana-1.');
});

it('shows calendar weather only on matching forecast dates', () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-06T12:00:00-05:00'));
  const preferences = { ...defaultConfiguration.regionalPreferences, temperatureUnit: 'F' as const };
  const weather: WeatherData = {
    status: 'ready', condition: 'rain', current: 10, high: 12,
    week: [{ date: '2026-12-07', condition: 'rain', high: 12, low: 2 }],
  };
  const renderCalendar = (forecast: WeatherData) => act(() => root.render(
    <CalendarApp active={false} preferences={preferences} settings={defaultConfiguration.moduleSettings.agenda} weather={forecast} />,
  ));
  const badges = (selector: string) => [...container.querySelectorAll(`${selector} .calendar-day-weather`)];
  renderCalendar(weather);
  expect(badges('.calendar-day-heading').map((badge) => badge.getAttribute('aria-label'))).toEqual(['Rain, high 54°F, low 36°F']);
  expect(badges('.calendar-agenda-day')).toHaveLength(1);
  act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Month')!.click());
  expect(badges('.calendar-month-day')).toHaveLength(1);
  renderCalendar({ status: 'offline' });
  expect(badges('.calendar-month-day')).toHaveLength(0);
});

it('shows imminent rain beside the current Time & Weather reading until the forecast time', () => {
  const rainExpectedBy = Date.parse('2026-12-06T21:45:00-05:00');
  function renderTime(offset: number) {
    act(() => root.render(<TimeWeather preferences={defaultConfiguration.regionalPreferences}
      sampleTime={new Date(rainExpectedBy + offset)}
      data={{ status: 'ready', condition: 'cloudy', current: 10, high: 12, rainExpectedBy }} />));
    return container.querySelector('.time-weather-now p')?.textContent;
  }
  expect(renderTime(-5 * 60_000)).toBe('Cloudy · Rain soon');
  expect(renderTime(0)).toBe('Cloudy');
});

it.each([1, 2])('tracks simultaneous Weather and Countdown drags with Weather pointer %i', (weatherId) => {
  act(() => root.render(<>
    <Weather preferences={defaultConfiguration.regionalPreferences} sampleTime={new Date('2026-11-29T15:00:00-05:00')} />
    <CountdownCounter days={7} format={new Intl.NumberFormat('en-US')} onTap={() => {}} />
  </>));
  const weather = container.querySelector<HTMLElement>('.weather-window')!;
  const counter = container.querySelector('.countdown-flip-gesture')!;
  Object.defineProperty(weather, 'clientHeight', { value: 200 });
  const counterId = 3 - weatherId;
  for (const id of [1, 2]) {
    const target = id === weatherId ? weather : counter;
    Object.defineProperty(target, 'setPointerCapture', { value: vi.fn() });
    touch(target, 'pointerdown', 100, 160, 0, id);
  }
  touch(weather, 'pointermove', 100, 60, 10, weatherId);
  touch(counter, 'lostpointercapture', 100, 160, 15, weatherId);
  touch(counter, 'pointermove', 100, 112, 20, counterId);
  expect(weather.style.getPropertyValue('--weather-slide')).toBe('50%');
  expect(counter.textContent).toBe('9');
  touch(weather, 'pointerup', 100, 60, 30, weatherId);
  touch(counter, 'pointermove', 100, 88, 40, counterId);
  expect(counter.textContent).toBe('10');
  touch(counter, 'pointerup', 100, 88, 50, counterId);
});

it('peeks at tomorrow while dragging and opens Weather only on a tap', () => {
  const onOpen = vi.fn();
  act(() => root.render(<Weather preferences={defaultConfiguration.regionalPreferences}
    sampleTime={new Date('2026-11-29T15:00:00-05:00')} onOpen={onOpen} />));
  const card = container.querySelector<HTMLElement>('.weather-window')!;
  Object.defineProperties(card, {
    clientHeight: { value: 200 },
    setPointerCapture: { value: vi.fn() },
  });

  touch(card, 'pointerdown', 100, 160, 0);
  touch(card, 'pointermove', 102, 60, 100);
  expect(card.style.getPropertyValue('--weather-slide')).toBe('50%');
  touch(card, 'pointerup', 102, 60, 200);
  expect(card.style.getPropertyValue('--weather-slide')).toBe('0%');

  const click = () => act(() => {
    card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  });
  click();
  expect(onOpen).not.toHaveBeenCalled();

  touch(card, 'pointerdown', 100, 160, 300);
  touch(card, 'pointerup', 100, 160, 320);
  click();
  expect(onOpen).toHaveBeenCalledOnce();
});

it('lists all five games and launches Tic Tac Toe from Games without Pi access and ignores old game pins', () => {
  localStorage.setItem('daylight.app-tray-pins', JSON.stringify(['dashboard', 'boxing']));
  onTestFinished(() => localStorage.removeItem('daylight.app-tray-pins'));
  const show = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  onTestFinished(() => { HTMLDialogElement.prototype.showModal = show; });
  const { onSwitch } = renderApps('boxing');
  const tray = container.querySelector('nav')!;
  expect(Array.from(tray.querySelectorAll('button'), button => button.textContent))
    .toEqual(['Dashboard', 'Games', 'Apps', 'Settings']);
  const games = tray.querySelector<HTMLButtonElement>('[aria-current="page"]')!;
  expect(games.textContent).toBe('Games');
  act(() => games.click());
  const dialog = document.querySelector<HTMLDialogElement>('.games-launch-dialog')!;
  dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new Event('close')); };
  const tiles = [...dialog.querySelectorAll<HTMLButtonElement>('.wall-app-grid button')];
  expect(tiles.map(tile => tile.textContent)).toEqual(['Tic Tac Toe', 'Four in a Row', 'Shuffleboard', 'Plinko', 'Boxing']);
  act(() => tiles[0].click());
  expect(onSwitch).toHaveBeenCalledWith('tic-tac-toe');
  expect(dialog.open).toBe(false);
});

it('opens unpinned apps temporarily and remembers tray edits without losing saved order', () => {
  const render = (active: WallApp) => root.render(<WallApps active={active} dashboard="Dashboard"
    settings home="Home" letterBoard="Board" onSwitch={render} onSettings={() => {}} keepDockOpen />);
  const tray = () => Array.from(container.querySelectorAll('nav button'), (button) => button.textContent);
  const click = (scope: string, name: string) => act(() => {
    Array.from(container.querySelectorAll<HTMLButtonElement>(scope + ' button')).find((button) => button.textContent === name)!.click();
  });
  localStorage.setItem('daylight.app-tray-order', JSON.stringify(['letter-board', 'home', 'dashboard']));
  try {
    act(() => render('dashboard'));
    expect(tray()).toEqual(['Letter Board', 'Dashboard', 'Games', 'Apps', 'Settings']);
    const dialog = container.querySelector('dialog')!;
    dialog.showModal = () => { dialog.open = true; };
    dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new Event('close')); };
    click('nav', 'Apps');
    expect(dialog.open).toBe(true);
    expect(dialog.textContent).not.toContain('Sonos');
    expect(dialog.textContent).not.toContain('Tic Tac Toe');
    click('dialog', 'Home');
    expect(dialog.open).toBe(false);
    expect(tray()).toContain('Home');
    click('nav', 'Dashboard');
    expect(tray()).not.toContain('Home');
    expect(dialog.textContent).not.toContain('Edit tray');
    for (const name of ['Letter Board', 'Home']) {
      const label = [...container.querySelectorAll('.tray-settings label')].find(item => item.textContent === name);
      act(() => label!.querySelector('input')!.click());
    }
    act(() => root.render(null));
    act(() => render('dashboard'));
    expect(tray()).toEqual(['Home', 'Dashboard', 'Games', 'Apps', 'Settings']);
  } finally {
    localStorage.removeItem('daylight.app-tray-order');
    localStorage.removeItem('daylight.app-tray-pins');
  }
});

it('reorders tray settings by touch and keyboard, cancels drags and resets local preferences', () => {
  const key = 'daylight.app-tray-order';
  onTestFinished(() => {
    for (const name of ['order', 'pins', 'edge']) localStorage.removeItem('daylight.app-tray-' + name);
  });
  act(() => root.render(<WallApps settings active="dashboard" dashboard="Dashboard" letterBoard="Board"
    home="Home" onSwitch={vi.fn()} onSettings={vi.fn()} keepDockOpen />));
  const list = container.querySelector<HTMLDivElement>('.tray-settings-list')!;
  const tray = () => [...container.querySelectorAll('nav button')].map(button => button.textContent);
  const handle = list.querySelector<HTMLButtonElement>('[aria-label="Move Dashboard"]')!;
  list.setPointerCapture = vi.fn();
  for (const row of list.children) {
    row.getBoundingClientRect = () => new DOMRect(0, [...list.children].indexOf(row) * 60, 300, 60);
  }
  touch(handle, 'pointerdown', 20, 30, 0);
  touch(list, 'pointermove', 20, 105, 30);
  expect(list.firstElementChild?.textContent).toBe('Letter Board');
  touch(list, 'pointercancel', 20, 105, 50);
  expect(list.firstElementChild?.textContent).toBe('Dashboard');
  expect(localStorage.getItem(key)).toBeNull();
  touch(handle, 'pointerdown', 20, 30, 100);
  touch(list, 'pointermove', 20, 105, 130);
  touch(list, 'pointerup', 20, 105, 150);
  expect(tray().slice(0, 2)).toEqual(['Letter Board', 'Dashboard']);
  expect(JSON.parse(localStorage.getItem(key)!).slice(0, 2)).toEqual(['letter-board', 'dashboard']);
  act(() => { handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
  expect(JSON.parse(localStorage.getItem(key)!).slice(0, 3)).toEqual(['letter-board', 'weather', 'dashboard']);
  act(() => container.querySelector<HTMLButtonElement>('.tray-settings [aria-label="Bottom"]')!.click());
  expect(container.querySelector('.wall-dock-layer')?.getAttribute('data-edge')).toBe('bottom');
  act(() => list.querySelector('input')!.click());
  expect(tray()).not.toContain('Letter Board');
  act(() => container.querySelector<HTMLButtonElement>('.tray-settings > button')!.click());
  expect(tray()).toEqual(['Dashboard', 'Letter Board', 'Games', 'Apps', 'Settings']);
  expect(localStorage.getItem('daylight.app-tray-edge')).toBe('top');
  expect(JSON.parse(localStorage.getItem(key)!).slice(0, 3)).toEqual(['dashboard', 'letter-board', 'weather']);
});

it('keeps turns across app switches, locks winning boards, and handles a draw after replay', () => {
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  renderApps('tic-tac-toe');
  const cells = container.querySelectorAll<HTMLButtonElement>('.tic-board button');
  const play = (...moves: number[]) => moves.forEach((index) => act(() => cells[index].click()));
  const status = container.querySelector('.tic-tac-toe [role="status"]')!;
  play(0, 0);
  renderApps('dashboard');
  renderApps('tic-tac-toe');
  expect(status.textContent).toBe('O’s turn');
  play(1, 4, 2, 8, 5);
  expect(status.textContent).toBe('X wins!');
  expect(context).toHaveBeenCalledOnce();
  expect(container.querySelector('.tic-tac-toe[data-winner="X"] canvas')).not.toBeNull();
  expect(cells[5].getAttribute('aria-label')).toContain('empty');
  expect(container.querySelectorAll('[data-winning="true"]')).toHaveLength(3);
  act(() => container.querySelector<HTMLButtonElement>('.tic-actions button')!.click());
  play(0, 1, 2, 4, 3, 5, 7, 6, 8);
  expect(status.textContent).toBe('Draw!');
  expect(container.querySelector('.tic-tac-toe canvas')).toBeNull();
  expect(context).toHaveBeenCalledOnce();
});

it('mutes both marks across restarts and restores sound without changing turns', () => {
  const playMark = vi.spyOn(gameEffects, 'playMark').mockImplementation(() => {});
  const close = vi.fn();
  vi.stubGlobal('AudioContext', class { close = close; });
  renderApps('tic-tac-toe');
  const cells = container.querySelectorAll<HTMLButtonElement>('.tic-board button');
  const sound = container.querySelector<HTMLButtonElement>('[aria-label="Mute sounds"]')!;
  act(() => cells[0].click());
  expect(playMark).toHaveBeenCalledWith(expect.anything(), 'X');
  act(() => sound.click());
  expect(close).toHaveBeenCalledOnce();
  expect(sound.getAttribute('aria-label')).toBe('Unmute sounds');
  act(() => cells[1].click());
  act(() => container.querySelector<HTMLButtonElement>('.tic-actions button')!.click());
  act(() => cells[0].click());
  expect(playMark).toHaveBeenCalledOnce();
  act(() => sound.click());
  act(() => cells[1].click());
  expect(playMark).toHaveBeenLastCalledWith(expect.anything(), 'O');
});

it('shows the winning color without animation for reduced motion', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  renderApps('tic-tac-toe');
  const cells = container.querySelectorAll<HTMLButtonElement>('.tic-board button');
  for (const index of [0, 1, 2, 4, 3, 7]) act(() => cells[index].click());
  const game = container.querySelector('.tic-tac-toe')!;
  expect(game.getAttribute('data-winner')).toBe('O');
  expect(game.querySelector('[role="status"]')?.textContent).toBe('O wins!');
  expect(game.querySelector('[data-celebrating="true"], canvas')).toBeNull();
});

function openGameGuide() {
  const showModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true, value(this: HTMLDialogElement) { this.open = true; },
  });
  try {
    act(() => container.querySelector<HTMLButtonElement>('[data-position="active"] .game-help')!.click());
  } finally {
    if (showModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', showModal);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  }
  const guide = container.querySelector<HTMLDialogElement>('.game-guide[open]')!;
  expect(guide.querySelectorAll('section > svg')).toHaveLength(3);
  return () => act(() => { guide.dispatchEvent(new Event('close')); });
}

describe('Quick Turn', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    renderApps('tic-tac-toe');
  });
  afterEach(() => { vi.useRealTimers(); });

  const toggle = () => act(() => container.querySelector<HTMLButtonElement>('.tic-actions [aria-pressed]')!.click());
  const restart = () => act(() => container.querySelector<HTMLButtonElement>('.tic-actions button')!.click());
  const clock = () => container.querySelector('.tic-clock [role="progressbar"]');
  const status = () => container.querySelector('.tic-tac-toe p')!.textContent;
  const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  function play(...moves: number[]) {
    const cells = container.querySelectorAll<HTMLButtonElement>('.tic-board button');
    moves.forEach((index) => act(() => cells[index].click()));
  }
  const draw = () => play(0, 1, 2, 4, 3, 5, 7, 6, 8);

  it('freezes Quick Turn while the illustrated guide is open', () => {
    toggle();
    advance(5_000);
    const close = openGameGuide();
    advance(20_000);
    expect(clock()?.getAttribute('aria-valuenow')).toBe('10');
    close();
    advance(1_000);
    expect(clock()?.getAttribute('aria-valuenow')).toBe('9');
  });

  it('increases tile shake over the last ten seconds and clears it on moves and timeout', () => {
    const board = container.querySelector<HTMLElement>('.tic-board')!;
    const shake = () => board.style.getPropertyValue('--shake');
    toggle();
    advance(4_999);
    expect(shake()).toBe('');
    advance(1);
    expect(shake()).toBe('0.1');
    advance(9_000);
    expect(shake()).toBe('1');
    play(0);
    expect(shake()).toBe('');
    advance(15_000);
    expect(shake()).toBe('');
    expect(container.querySelector('.tic-tac-toe[data-winner="X"]')?.hasAttribute('data-turn')).toBe(false);
  });

  it('counts wins across rounds and clears both scores without changing the current turn or clock', () => {
    const scores = () => Array.from(container.querySelectorAll('.tic-tac-toe .tic-scores strong'), (node) => Number(node.textContent));
    const reset = () => act(() => container.querySelector<HTMLButtonElement>('.tic-scores button')!.click());
    expect(scores()).toEqual([0, 0]);
    play(0, 3, 1, 4, 2, 5);
    expect(scores()).toEqual([1, 0]);
    restart();
    draw();
    expect(scores()).toEqual([1, 0]);
    restart();
    play(0, 1, 2, 4, 3, 7);
    restart();
    toggle();
    advance(15_000);
    renderApps('dashboard');
    renderApps('tic-tac-toe');
    expect(scores()).toEqual([1, 2]);
    restart();
    toggle();
    play(4);
    advance(5_000);
    reset();
    expect(scores()).toEqual([0, 0]);
    expect(status()).toBe('O’s turn');
    expect(Number(clock()?.getAttribute('aria-valuenow'))).toBe(10);
    advance(10_000);
    expect(scores()).toEqual([1, 0]);
    reset();
    expect(scores()).toEqual([0, 0]);
    expect(status()).toBe('X wins!');
  });

  it('animates once per move and resumes from the exact time left', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ cancel }));
    const prototype = HTMLSpanElement.prototype;
    const original = Object.getOwnPropertyDescriptor(prototype, 'animate');
    Object.defineProperty(prototype, 'animate', { configurable: true, value: animate });
    try {
      toggle();
      advance(3_750);
      expect(animate).toHaveBeenCalledTimes(1);
      renderApps('dashboard');
      expect(cancel).toHaveBeenCalledOnce();
      renderApps('tic-tac-toe');
      expect(animate).toHaveBeenLastCalledWith(
        [{ transform: 'scaleX(0.75)' }, { transform: 'scaleX(0)' }],
        expect.objectContaining({ duration: 11_250, easing: 'linear' }),
      );
      play(4);
      expect(animate).toHaveBeenLastCalledWith(expect.any(Array), expect.objectContaining({ duration: 15_000 }));
      toggle();
      expect(cancel).toHaveBeenCalledTimes(3);
    } finally {
      if (original) Object.defineProperty(prototype, 'animate', original);
      else Reflect.deleteProperty(prototype, 'animate');
    }
  });

  it('starts after three draws, shortens to five seconds, then resets on a win', () => {
    for (const seconds of [0, 0, 15, 10, 5, 5]) {
      draw();
      expect(status()).toBe('Draw!');
      expect(clock()).toBeNull();
      advance(20_000);
      restart();
      expect(Number(clock()?.getAttribute('aria-valuemax') ?? 0)).toBe(seconds);
    }
    play(0, 3, 1, 4, 2);
    expect(status()).toBe('X wins!');
    restart();
    draw();
    restart();
    expect(clock()).toBeNull();
  });

  it('resets only on a valid move, pauses offscreen and awards the game on expiry', () => {
    toggle();
    advance(14_500);
    play(0);
    expect(Number(clock()?.getAttribute('aria-valuenow'))).toBe(15);
    advance(3_500);
    play(0);
    expect(Number(clock()?.getAttribute('aria-valuenow'))).toBe(12);
    renderApps('dashboard');
    advance(30_000);
    renderApps('tic-tac-toe');
    advance(11_499);
    expect(status()).toBe('O’s turn');
    advance(1);
    play(1);
    expect(status()).toBe('X wins!');
    expect(container.querySelector('.tic-clock')?.textContent).toContain('O ran out of time');
    restart();
    expect(clock()).toBeNull();
  });

  it('can disable a timed round or a pending automatic clock and restart at 15 seconds', () => {
    toggle();
    draw();
    restart();
    expect(Number(clock()?.getAttribute('aria-valuemax'))).toBe(10);
    advance(9_000);
    toggle();
    advance(20_000);
    expect(status()).toBe('X’s turn');
    for (let i = 0; i < 3; i++) {
      draw();
      if (i === 2) toggle();
      restart();
    }
    expect(clock()).toBeNull();
    toggle();
    advance(14_000);
    restart();
    expect(Number(clock()?.getAttribute('aria-valuenow'))).toBe(15);
    advance(15_000);
    expect(status()).toBe('O wins!');
  });
});

it('shifts icons on hold and drag, persists the order, and keeps Settings fixed', () => {
  vi.useFakeTimers();
  const storageKey = 'daylight.app-tray-order';
  localStorage.removeItem(storageKey);
  try {
    const { onSwitch } = renderApps();
    const row = container.querySelector<HTMLDivElement>('.wall-dock-apps')!;
    Object.assign(row, { setPointerCapture: vi.fn(), hasPointerCapture: () => false });
    const slots = Array.from(row.querySelectorAll<HTMLElement>('[data-tray-app]'));
    slots.forEach((slot) => {
      const rect = () => new DOMRect(Array.from(row.children).indexOf(slot) * 80, 0, 80, 54);
      slot.getBoundingClientRect = rect;
      slot.querySelector('button')!.getBoundingClientRect = rect;
    });
    const source = slots[0].querySelector('button')!;
    touch(source, 'pointerdown', 40, 25, 0);
    act(() => { vi.advanceTimersByTime(350); });
    expect(row.setPointerCapture).toHaveBeenCalledWith(1);
    touch(row, 'pointermove', 130, 25, 380);
    expect(Array.from(row.children).map((slot) => (slot as HTMLElement).dataset.trayApp))
      .toEqual(['letter-board', 'dashboard']);
    touch(row, 'pointerup', 130, 25, 400);
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual(
      ['letter-board', 'dashboard', 'weather', 'calendar', 'sonos', 'home', 'photos', 'tic-tac-toe', 'four-in-a-row', 'shuffleboard', 'plinko', 'boxing', 'whiteboard'],
    );
    expect(row.nextElementSibling?.textContent).toBe('Games');
    expect(row.parentElement?.lastElementChild?.textContent).toBe('Settings');
    expect(onSwitch).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
    localStorage.removeItem(storageKey);
  }
});

it('enters dashboard Arrange on a hold without activating the tile or mistaking a swipe for a hold', () => {
  vi.useFakeTimers();
  try {
    const openWeather = vi.fn();
    act(() => root.render(<Dashboard configuration={defaultConfiguration} layoutLocked={false}
      onChange={() => {}} onOpenWeather={openWeather} />));
    const panel = container.querySelector<HTMLElement>('.wall-preview')!;
    const weather = panel.querySelector<HTMLElement>('.weather-window')!;
    Object.defineProperty(weather, 'setPointerCapture', { value: vi.fn() });
    const click = (node: HTMLElement) => act(() => {
      node.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    });
    expect(panel.querySelector('.dashboard-actions')).toBeNull();
    touch(weather, 'pointerdown', 40, 50, 0);
    touch(weather, 'pointermove', 24, 52, 30);
    act(() => { vi.advanceTimersByTime(650); });
    touch(weather, 'pointerup', 24, 52, 480);
    expect(panel.classList.contains('arranging')).toBe(false);

    touch(weather, 'pointerdown', 40, 50, 500);
    touch(weather, 'pointerup', 40, 50, 600);
    click(weather);
    expect(openWeather).toHaveBeenCalledTimes(1);

    touch(weather, 'pointerdown', 40, 50, 700);
    act(() => { vi.advanceTimersByTime(650); });
    expect(panel.classList.contains('arranging')).toBe(true);
    touch(weather, 'pointerup', 40, 50, 1160);
    click(weather);
    expect(openWeather).toHaveBeenCalledTimes(1);
    const done = panel.querySelector<HTMLButtonElement>('.dashboard-actions button')!;
    touch(done, 'pointerdown', 40, 50, 1200);
    click(done);
    expect(panel.classList.contains('arranging')).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it('cancels Arrange when the Meals list takes over a drag, even if the finger pauses', () => {
  vi.useFakeTimers();
  const cleanup = installDragScroll(document);
  try {
    const configuration = { ...defaultConfiguration, modules: defaultConfiguration.modules.map((module) => ({
      ...module, size: 'medium' as const, enabled: module.id === 'meals',
    })) };
    act(() => root.render(<Dashboard configuration={configuration} meals={mealFixtures.typical.data.meals}
      layoutLocked={false} onChange={() => {}} />));
    const list = container.querySelector<HTMLElement>('.meal-week')!;
    list.style.overflowY = 'auto';
    Object.defineProperties(list, { scrollHeight: { value: 500 }, clientHeight: { value: 200 } });
    const dish = list.querySelector('.meal-entry')!;
    touch(dish, 'pointerdown', 40, 90, 0);
    touch(dish, 'pointermove', 40, 82, 50);
    expect(list.scrollTop).toBe(8);
    act(() => { vi.advanceTimersByTime(800); });
    expect(container.querySelector('.arranging')).toBeNull();
    touch(dish, 'pointerup', 40, 82, 850);
    touch(dish, 'pointerdown', 40, 82, 900);
    act(() => { vi.advanceTimersByTime(650); });
    expect(container.querySelector('.arranging')).not.toBeNull();
  } finally {
    cleanup();
    vi.useRealTimers();
  }
});

it('previews a dashboard reorder during the drag and saves only when dropped', () => {
  vi.useFakeTimers();
  try {
    const onChange = vi.fn();
    const configuration = { ...defaultConfiguration, modules: defaultConfiguration.modules.map((module) => ({
      ...module, size: 'medium' as const, enabled: module.id === 'clock' || module.id === 'weather',
    })) };
    const render = vi.fn();
    act(() => root.render(<Profiler id="dashboard" onRender={render}>
      <Dashboard configuration={configuration} layoutLocked={false} arrangeHoldMs={800} onChange={onChange} />
    </Profiler>));
    const grid = container.querySelector<HTMLDivElement>('.dashboard-grid')!;
    grid.getBoundingClientRect = () => new DOMRect(0, 0, 200, 100);
    Object.assign(grid, { setPointerCapture: vi.fn(), hasPointerCapture: () => true });
    for (const slot of Array.from(grid.children)) {
      Object.defineProperties(slot, {
        offsetLeft: { get: () => Array.from(grid.children).indexOf(slot) * 100 },
        offsetTop: { value: 0 }, offsetWidth: { value: 100 }, offsetHeight: { value: 100 },
      });
    }
    const source = grid.querySelector('[data-module-id="clock"] .module-content')!;
    touch(source, 'pointerdown', 50, 50, 0);
    act(() => { vi.advanceTimersByTime(799); });
    expect(container.querySelector('.wall-preview')?.classList.contains('arranging')).toBe(false);
    act(() => { vi.advanceTimersByTime(1); });
    touch(source, 'pointerup', 50, 50, 460);
    touch(source, 'pointerdown', 50, 50, 500);
    expect(grid.setPointerCapture).toHaveBeenCalledWith(1);
    touch(grid, 'pointermove', 165, 50, 620);
    expect(grid.firstElementChild?.getAttribute('data-module-id')).toBe('weather');
    expect(onChange).not.toHaveBeenCalled();
    render.mockClear();
    touch(grid, 'pointercancel', 10, 10, 625, 2);
    touch(grid, 'lostpointercapture', 10, 10, 626, 2);
    touch(grid, 'pointermove', 170, 55, 630);
    expect(container.querySelector<HTMLElement>('.drag-preview')?.style.getPropertyValue('--drag-x')).toBe('170px');
    expect(render).not.toHaveBeenCalled();
    touch(grid, 'pointerup', 170, 55, 640);
    expect(onChange.mock.calls[0][0].modules.slice(0, 2).map(({ id }: { id: string }) => id)).toEqual(['weather', 'clock']);
  } finally {
    vi.useRealTimers();
  }
});

it('replaces an elapsed birthday countdown with balloons until local midnight', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-12-20T04:59:57Z'));
    act(() => root.render(<DashboardModuleView id="countdown" size="small"
      preferences={defaultConfiguration.regionalPreferences} data={{
        upcoming: { status: 'ready', events: [
          { id: 'birthday', calendar: 'family', dedicated: true, title: 'Alex’s birthday', eventType: 'Birthday', startsAt: '2026-12-20T04:59:58Z' },
          { id: 'next', calendar: 'family', dedicated: true, title: 'Family trip', startsAt: '2026-12-21' },
        ] },
      }} />));
    expect(container.querySelector('.countdown-time')).not.toBeNull();
    act(() => vi.advanceTimersByTime(1000));
    expect(container.querySelector('.countdown-celebration-greeting')?.textContent).toBe('Happy birthday!');
    expect(container.querySelectorAll('.countdown-balloon')).toHaveLength(3);
    expect(container.querySelector('.dashboard-pet')).toBeNull();
    act(() => vi.advanceTimersByTime(1999));
    expect(container.querySelector('.countdown-celebration-greeting')).not.toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(container.querySelector('.countdown-celebration-greeting')).toBeNull();
    expect(container.querySelector('.countdown-title')?.textContent).toBe('Family trip');
  } finally {
    vi.useRealTimers();
  }
});

it.each([
  [-96, ['11', '10', '9', '8', '7']],
  [72, ['4', '5', '6', '7']],
] as const)('flips the countdown back through each number after release (%s px)', (distance, values) => {
  vi.useFakeTimers();
  try {
    act(() => root.render(<CountdownCounter days={7} format={new Intl.NumberFormat('en-US')} onTap={() => {}} />));
    const board = container.querySelector('.countdown-flip-gesture')!;
    Object.defineProperty(board, 'setPointerCapture', { value: vi.fn() });
    touch(board, 'pointerdown', 50, 150, 0);
    touch(board, 'pointermove', 50, 150 + distance, 40);
    touch(board, 'pointerup', 50, 150 + distance, 50);
    expect(board.textContent).toBe(values[0]);
    act(() => { vi.advanceTimersByTime(999); });
    expect(board.textContent).toBe(values[0]);
    const intervals = [];
    for (const [index, value] of values.slice(1).entries()) {
      const before = Date.now();
      act(() => { vi.advanceTimersToNextTimer(); });
      if (index > 0) intervals.push(Date.now() - before);
      expect(board.textContent).toBe(value);
    }
    if (intervals.length === 3) {
      expect(intervals[0]).toBeGreaterThan(intervals[1]);
      expect(intervals[2]).toBeGreaterThan(intervals[1]);
    }
  } finally {
    vi.useRealTimers();
  }
});

describe('Four in a Row', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(gameEffects, 'celebrate').mockImplementation(() => undefined);
  });
  afterEach(() => { vi.useRealTimers(); });

  function startGame() {
    renderApps('four-in-a-row');
    const game = container.querySelector('.four-in-a-row')!;
    const columns = game.querySelectorAll<HTMLButtonElement>('.four-board button');
    const tap = (column: number) => act(() => columns[column].click());
    const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
    return { game, tap, wait };
  }

  it('ignores repeated taps, locks a win and keeps the score on replay', () => {
    const { game, tap, wait } = startGame();
    tap(0);
    wait(250);
    tap(1);
    expect(game.querySelectorAll('.four-disc')).toHaveLength(1);
    for (const column of [1, 0, 1, 0, 1, 0, 2]) {
      wait(600);
      tap(column);
    }
    expect(game.querySelector('[role="status"]')?.textContent).toBe('X wins!');
    expect(game.querySelectorAll('.four-outline rect')).toHaveLength(1);
    expect(game.querySelector('.four-outline rect')?.getAttribute('width')).toBe('4');
    expect(game.querySelectorAll('.four-disc')).toHaveLength(7);
    act(() => game.querySelector<HTMLButtonElement>('.tic-actions button')!.click());
    expect(game.querySelectorAll('.four-disc')).toHaveLength(0);
    expect(game.querySelector('strong')?.textContent).toBe('1');
  });

  it('waits for Help to close before making the solo move', () => {
    const { game, tap, wait } = startGame();
    act(() => game.querySelector<HTMLButtonElement>('[aria-pressed]')!.click());
    tap(3);
    const close = openGameGuide();
    wait(1500);
    expect(game.querySelectorAll('.four-disc')).toHaveLength(1);
    close();
    wait(900);
    expect(game.querySelectorAll('.four-disc')).toHaveLength(2);
  });

  it('pauses the solo opponent offscreen and cancels pending moves on restart', () => {
    const { game, tap, wait } = startGame();
    act(() => game.querySelector<HTMLButtonElement>('[aria-pressed]')!.click());
    tap(3);
    renderApps('dashboard');
    wait(1500);
    expect(game.querySelectorAll('.four-disc')).toHaveLength(1);
    renderApps('four-in-a-row');
    wait(900);
    expect(game.querySelectorAll('.four-disc')).toHaveLength(2);
    wait(600);
    tap(2);
    act(() => game.querySelector<HTMLButtonElement>('.tic-actions button')!.click());
    wait(1500);
    expect(game.querySelectorAll('.four-disc')).toHaveLength(0);
  });
});

it('plays alternating Shuffleboard shots and carries points into the next round', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  let frame: FrameRequestCallback | undefined;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => { frame = undefined; });
  renderApps('shuffleboard');
  const game = container.querySelector('.shuffleboard')!;
  const board = game.querySelector<HTMLElement>('.shuffle-board')!;
  vi.spyOn(board, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 480, 900));
  const puck = board.querySelector<HTMLButtonElement>('.shuffle-launch')!;
  puck.setPointerCapture = vi.fn();
  touch(puck, 'pointerdown', 240, 680, 0);
  touch(puck, 'pointermove', 240, 825, 30);
  touch(puck, 'pointerup', 240, 680, 60);
  expect(puck.getAttribute('aria-disabled')).toBe('false');
  for (let i = 0; i < 8; i++) {
    expect(game.getAttribute('data-turn')).toBe(i % 2 ? 'O' : 'X');
    touch(puck, 'pointerdown', 240, 680, 100);
    touch(puck, 'pointerup', i === 0 ? 252 : 240, i === 0 ? 810 : 850, 500);
    expect(puck.getAttribute('aria-disabled')).toBe('true');
    if (!i) {
      const close = openGameGuide();
      expect(frame).toBeUndefined();
      close();
      expect(frame).toBeDefined();
      renderApps('dashboard');
      expect(frame).toBeUndefined();
      renderApps('shuffleboard');
    }
    act(() => frame!(performance.now()));
  }
  expect(game.textContent).toContain('Round 1 · X +3');
  act(() => game.querySelector<HTMLButtonElement>('.shuffle-next')!.click());
  expect(game.getAttribute('data-turn')).toBe('O');
  expect(game.querySelector('.tic-scores strong')!.textContent).toBe('3');
  expect(game.textContent).toContain('Round 2 · Puck 1 of 4');
});

it('pauses Shuffleboard playback for Help and cancels it on restart', () => {
  const animation = {
    playState: 'running',
    onfinish: null as (() => void) | null,
    pause() { this.playState = 'paused'; },
    play() { this.playState = 'running'; },
    cancel() { this.playState = 'idle'; },
  };
  const animate = vi.fn(() => animation);
  renderApps('shuffleboard');
  const game = container.querySelector('.shuffleboard')!;
  const board = game.querySelector<HTMLElement>('.shuffle-board')!;
  vi.spyOn(board, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 480, 900));
  const puck = board.querySelector<HTMLButtonElement>('.shuffle-launch')!;
  puck.setPointerCapture = vi.fn();
  const original = HTMLDivElement.prototype.animate;
  HTMLDivElement.prototype.animate = animate as unknown as typeof original;
  try {
    touch(puck, 'pointerdown', 240, 680, 100);
    touch(puck, 'pointerup', 240, 810, 500);
    expect(animation.onfinish).toBeTypeOf('function');
    const close = openGameGuide();
    expect(animation.playState).toBe('paused');
    expect(animation.onfinish).toBeNull();
    close();
    expect(animation.playState).toBe('running');
    expect(animate).toHaveBeenCalledTimes(1);
    act(() => game.querySelector<HTMLButtonElement>('.tic-actions button')!.click());
    expect(animation.playState).toBe('idle');
    expect(animation.onfinish).toBeNull();
    expect(puck.getAttribute('aria-disabled')).toBe('false');
  } finally {
    HTMLDivElement.prototype.animate = original;
  }
});

it('cycles four Plinko colors, declares a winner and resets for a new game', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  renderApps('plinko');
  const game = container.querySelector('.plinko')!;
  const count = game.querySelector<HTMLSelectElement>('select[aria-label="Players"]')!;
  expect(count.value).toBe('2');
  act(() => {
    count.value = '4';
    count.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const king = vi.spyOn(plinko, 'drop').mockReturnValue({ slot: 3, frames: [{ x: 350, y: 53, angle: 0, hit: -1 }] });
  try {
    for (let i = 0; i < 13; i++) {
      expect(game.getAttribute('data-turn')).toBe(['Blue', 'Pink', 'Mint', 'Gold'][i % 4]);
      act(() => game.querySelector<HTMLButtonElement>('.plinko-launch')!.click());
      expect(game.querySelector('.plinko-result')?.textContent).toContain('King +3');
      expect(game.querySelector('select')).toBeNull();
      expect(game.textContent).toContain('First to 10');
      if (i === 12) expect(game.getAttribute('data-winner')).toBe('Blue');
      act(() => game.querySelector<HTMLButtonElement>('.plinko-result button')!.click());
    }
    expect(game.querySelector<HTMLSelectElement>('select[aria-label="Players"]')?.value).toBe('4');
    expect(game.querySelector('.tic-scores strong')!.textContent).toBe('0');
  } finally {
    king.mockRestore();
  }
});

it('pauses Plinko for Help and app changes and cancels an in-flight drop on restart', () => {
  let frame: FrameRequestCallback | undefined;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => { frame = undefined; });
  renderApps('plinko');
  const game = container.querySelector('.plinko')!;
  const puck = game.querySelector<HTMLButtonElement>('.plinko-launch')!;
  vi.spyOn(puck, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 700, 105));
  puck.setPointerCapture = vi.fn();
  touch(puck, 'pointerdown', 350, 50, 0);
  touch(puck, 'pointermove', 200, 50, 50);
  touch(puck, 'pointerup', 200, 50, 100);
  act(() => frame!(performance.now() + 500));
  const close = openGameGuide();
  expect(frame).toBeUndefined();
  close();
  expect(frame).toBeDefined();
  renderApps('dashboard');
  expect(frame).toBeUndefined();
  renderApps('plinko');
  expect(frame).toBeDefined();
  act(() => game.querySelector<HTMLButtonElement>('.tic-actions button')!.click());
  expect(frame).toBeUndefined();
  act(() => puck.click());
  act(() => frame!(performance.now() + 10000));
  expect(game.querySelector('.plinko-result')).toBeTruthy();
});

it('plays numeric Plinko without party prompts and introduces the Joker for both players in round four', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  renderApps('plinko');
  const game = container.querySelector('.plinko')!;
  const click = (selector: string) => act(() => game.querySelector<HTMLButtonElement>(selector)!.click());
  click('.plinko-modes button:last-child');
  expect(game.querySelector('.plinko-slots')?.textContent).toBe('+2+1+1+3+1+1+2');
  const shot = vi.spyOn(plinko, 'drop').mockReturnValue({ slot: 1, frames: [{ x: 150, y: 53, angle: 0, hit: -1 }] });
  try {
    for (let i = 0; i < 6; i++) {
      expect(game.querySelector('[data-pocket="Joker"]')).toBeNull();
      click('.plinko-launch');
      expect(game.querySelector('.plinko-result')?.textContent).toContain('+1');
      expect(game.querySelector('.plinko-modes')).toBeNull();
      click('.plinko-result button');
    }
    const joker = game.querySelector('[data-pocket="Joker"]')!;
    expect(joker).toBeTruthy();
    shot.mockReturnValue({ slot: 2, frames: [{ x: 250, y: 53, angle: 0, hit: -1 }] });
    click('.plinko-launch');
    expect(game.querySelector('.plinko-result')?.textContent).toContain('Joker');
    click('.plinko-result button');
    expect(game.querySelector('[data-pocket="Joker"]')).toBe(joker);
    click('.tic-actions button');
    expect(game.querySelector('[data-pocket="Joker"]')).toBeNull();
    expect(game.querySelector('.plinko-modes [aria-pressed="true"]')?.textContent).toBe('Points');
  } finally {
    shot.mockRestore();
  }
});

it('keeps diagonal puck drags local, swings while held and stops on cancel', () => {
  let frame: FrameRequestCallback | undefined;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => { frame = undefined; });
  const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
  renderApps('plinko');
  const game = container.querySelector('.plinko')!;
  const page = game.closest<HTMLElement>('.wall-app-page')!;
  const puck = game.querySelector<HTMLButtonElement>('.plinko-launch')!;
  vi.spyOn(puck, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 700, 105));
  page.style.overflowY = 'auto';
  Object.defineProperties(page, { scrollHeight: { value: 900 }, clientHeight: { value: 600 } });
  page.setPointerCapture = vi.fn();
  puck.setPointerCapture = vi.fn();
  const cleanup = installDragScroll(document);
  const send = (type: string, x: number, y: number) => {
    const event = new MouseEvent(type, { bubbles: true, buttons: 1, clientX: x, clientY: y });
    Object.assign(event, { pointerType: 'mouse', isPrimary: true, pointerId: 1 });
    act(() => { puck.dispatchEvent(event); });
  };
  try {
    send('pointerdown', 350, 50);
    expect(game.querySelector('.plinko-hint')).toBeNull();
    send('pointermove', 352, 70);
    send('pointermove', 398, 150);
    expect(page.setPointerCapture).not.toHaveBeenCalled();
    clock.mockReturnValue(200);
    act(() => frame!(200));
    const transform = game.querySelector('.plinko-chip')!.getAttribute('transform')!;
    const [x, , angle] = transform.match(/-?[\d.]+/g)!.map(Number);
    expect(x).toBeLessThan(398);
    expect(angle).toBeGreaterThan(0);
    send('pointercancel', 398, 150);
    expect(frame).toBeUndefined();
    expect(game.querySelector('.plinko-hint')).toBeTruthy();
  } finally {
    cleanup();
  }
});

it.each([10, 15, 20, 25])('plays Plinko to %i points and keeps the target for a rematch', goal => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  renderApps('plinko');
  const game = container.querySelector('.plinko')!;
  const target = () => game.querySelector<HTMLSelectElement>('select[aria-label="Winning score"]')!;
  expect(target().value).toBe('10');
  act(() => {
    target().value = String(goal);
    target().dispatchEvent(new Event('change', { bubbles: true }));
  });
  const shot = vi.spyOn(plinko, 'drop').mockReturnValue({ slot: 3, frames: [{ x: 350, y: 53, angle: 0, hit: -1 }] });
  try {
    const turns = Math.ceil(goal / 3) * 2 - 1;
    for (let i = 1; i <= turns; i++) {
      act(() => game.querySelector<HTMLButtonElement>('.plinko-launch')!.click());
      expect(game.querySelector('.plinko-goal')?.textContent).toBe('First to ' + goal);
      expect(game.getAttribute('data-winner')).toBe(i === turns ? 'Blue' : null);
      act(() => game.querySelector<HTMLButtonElement>('.plinko-result button')!.click());
    }
    expect(target().value).toBe(String(goal));
  } finally {
    shot.mockRestore();
  }
});

it('follows the wall theme until a board color is chosen and restores the choice on reload', async () => {
  const rootElement = document.documentElement;
  const original = rootElement.dataset.appearance;
  onTestFinished(() => {
    if (original === undefined) delete rootElement.dataset.appearance;
    else rootElement.dataset.appearance = original;
  });
  rootElement.dataset.appearance = 'dark';
  let snapshot = { revision: 0, board: null };
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      snapshot = JSON.parse(String(init.body));
      return new Response(null, { status: 204 });
    }
    return Response.json(snapshot);
  }));
  const mode = () => container.querySelector<HTMLButtonElement>('.whiteboard-mode')!;
  renderApps('whiteboard', false);
  await act(async () => {});
  expect(mode().ariaPressed).toBe('true');
  await act(async () => { rootElement.dataset.appearance = 'light'; });
  expect(mode().ariaPressed).toBe('false');
  await act(async () => mode().click());
  expect(rootElement.dataset.appearance).toBe('light');
  expect(snapshot.board).toMatchObject({ neon: true });
  act(() => root.render(null));
  renderApps('whiteboard', false);
  await act(async () => {});
  expect(mode().ariaPressed).toBe('true');
  await act(async () => mode().click());
  await act(async () => { rootElement.dataset.appearance = 'dark'; });
  expect(mode().ariaPressed).toBe('false');
});

it('restores an editable neon board and saves a flattened copy to Photos', async () => {
  const saved = { width: 400, height: 600, neon: true, strokes: [
    { ink: 'Blue', width: 6, points: [{ x: 10, y: 15 }] },
    { ink: null, width: 20, points: [{ x: 20, y: 25 }] },
  ] };
  const request = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/photos') return new Response(null, { status: 201 });
    if (init?.method === 'PUT') return new Response(null, { status: 204 });
    return Response.json({ revision: 4, board: saved });
  });
  vi.stubGlobal('fetch', request);
  const ctx = { clearRect: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(), fillRect: vi.fn(), drawImage: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  const jpeg = new Blob(['photo'], { type: 'image/jpeg' });
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(jpeg));
  renderApps('whiteboard', false);
  await act(async () => {});
  const canvas = container.querySelector<HTMLCanvasElement>('.whiteboard canvas')!;
  expect(canvas.width).toBe(400);
  expect(ctx).toMatchObject({ globalCompositeOperation: 'destination-out' });
  expect(ctx.arc).toHaveBeenCalledTimes(2);
  canvas.parentElement!.style.backgroundColor = 'black';
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save to Photos"]')!.click());
  expect(ctx).toMatchObject({ fillStyle: 'rgb(0, 0, 0)' });
  expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 400, 600);
  expect(ctx.drawImage).toHaveBeenCalledWith(canvas, 0, 0, 400, 600);
  expect(request).toHaveBeenCalledWith('/api/photos', expect.objectContaining({ method: 'POST', body: jpeg }));
  expect(container.textContent).toContain('Saved to Photos');
  await act(async () => container.querySelector<HTMLButtonElement>('.whiteboard [aria-label="Undo"]')!.click());
  expect(JSON.parse(String(request.mock.calls.at(-1)?.[1]?.body))).toEqual({
    revision: 4, board: { ...saved, strokes: saved.strokes.slice(0, 1) },
  });
});

it('draws and erases on the wall, preserving strokes across app switches and undoing a clear', async () => {
  const request = vi.fn(async (_url: string, init?: RequestInit) => init?.method === 'PUT'
    ? new Response(null, { status: 204 }) : Response.json({ revision: 0, board: null }));
  vi.stubGlobal('fetch', request);
  renderApps('whiteboard', false);
  await act(async () => {});
  const board = container.querySelector<HTMLCanvasElement>('.whiteboard canvas')!;
  const ctx = {
    beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(),
    arc: vi.fn(), fill: vi.fn(), clearRect: vi.fn(), globalCompositeOperation: '',
  };
  let frame: FrameRequestCallback;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frame = callback; return 1; });
  const effect = {
    drawImage: vi.fn(), getImageData: () => ({ data: [22, 97, 209, 255] }),
    clearRect: vi.fn(), fillRect: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(),
    save: vi.fn(), translate: vi.fn(), rotate: vi.fn(), roundRect: vi.fn(), restore: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(effect as unknown as CanvasRenderingContext2D);
  Object.assign(board, {
    setPointerCapture: vi.fn(), getContext: () => ctx,
    getBoundingClientRect: () => new DOMRect(10, 20, 400, 600),
  });
  Object.defineProperties(board, { clientWidth: { value: 400, configurable: true }, clientHeight: { value: 600, configurable: true } });
  const click = (name: string) => act(() => {
    const button = Array.from(container.querySelectorAll<HTMLButtonElement>('.whiteboard button'))
      .find((item) => (item.ariaLabel ?? item.textContent?.trim()) === name)!;
    button.click();
  });
  touch(board, 'pointerdown', 20, 40, 0);
  expect(board.setPointerCapture).toHaveBeenCalledWith(1);
  expect(ctx.arc).toHaveBeenCalledWith(10, 20, 3, 0, 2 * Math.PI);
  touch(board, 'pointermove', 200, 300, 5, 2);
  expect(ctx.lineTo).not.toHaveBeenCalled();
  touch(board, 'pointerup', 60, 70, 10);
  expect(ctx.lineTo).toHaveBeenCalledWith(50, 50);

  renderApps('dashboard');
  renderApps('whiteboard', false);
  click('Eraser');
  touch(board, 'pointerdown', 40, 50, 20);
  const ring = container.querySelector('.whiteboard-eraser')!;
  expect(ring.getAttribute('transform')).toBe('translate(30 30) scale(22)');
  touch(board, 'pointerup', 40, 50, 30);
  expect(ring.hasAttribute('transform')).toBe(false);
  expect(ctx.globalCompositeOperation).toBe('destination-out');
  expect(ctx.fill).toHaveBeenCalledTimes(2);
  click('Undo');
  expect(ctx.globalCompositeOperation).toBe('source-over');
  expect(ctx.stroke).toHaveBeenCalledTimes(2);
  click('Clear');
  expect(container.querySelector('.whiteboard-sweep')).not.toBeNull();
  click('Undo');
  expect(container.querySelector('.whiteboard-sweep')).toBeNull();
  expect(ctx.stroke).toHaveBeenCalledTimes(3);
  click('Redo');
  expect(ctx.stroke).toHaveBeenCalledTimes(3);
  click('Undo');
  click('Neon');
  expect(ctx).toMatchObject({ strokeStyle: '#f5faff', shadowBlur: 10, lineWidth: 6 });
  click('Line');
  click('Bold');
  click('Blue');
  touch(board, 'pointerdown', 20, 40, 40);
  touch(board, 'pointermove', 60, 90, 50);
  expect(container.querySelector('.whiteboard-paper line')?.getAttribute('x2')).toBe('50');
  ctx.lineTo.mockClear();
  touch(board, 'pointerup', 100, 150, 60);
  expect(ctx.lineTo).toHaveBeenCalledExactlyOnceWith(90, 130);
  expect(ctx).toMatchObject({ strokeStyle: '#43deff', lineWidth: 14 });
  expect(container.querySelector<HTMLButtonElement>('.whiteboard [aria-label="Redo"]')?.disabled).toBe(true);
  const palette = container.querySelector('.whiteboard-colors')!;
  const mode = palette.querySelector('[aria-label="Neon"]')!;
  expect(mode.getAttribute('aria-pressed')).toBe('true');
  expect(mode.getAttribute('title')).toBe('Switch to light board');
  click('Neon');
  expect(mode.getAttribute('aria-pressed')).toBe('false');
  expect(palette.querySelector('[aria-label="Blue"]')?.getAttribute('aria-pressed')).toBe('true');
  expect(ctx).toMatchObject({ strokeStyle: '#1661d1', shadowBlur: 0, lineWidth: 14 });
  await act(async () => {});
  const last = JSON.parse(String(request.mock.calls.at(-1)?.[1]?.body));
  expect(last.board).toMatchObject({ width: 400, height: 600, neon: false, strokes: [{ ink: 'Black' }, { ink: 'Blue' }] });
  const paper = board.parentElement!;
  expect(paper.style.aspectRatio).toBe('400 / 600');
  board.getBoundingClientRect = () => new DOMRect(200, 0, 200, 300);
  touch(board, 'pointerdown', 210, 20, 70);
  touch(board, 'pointerup', 250, 75, 80);
  expect(ctx.lineTo).toHaveBeenLastCalledWith(100, 150);
  click('Clear');
  await act(async () => {});
  expect(JSON.parse(String(request.mock.calls.at(-1)?.[1]?.body)).board.strokes).toEqual([]);
  expect(paper.style.aspectRatio).toBe('400 / 600');
  ctx.clearRect.mockClear();
  act(() => { frame(0); frame(200); frame(540); });
  const [early, late] = effect.arc.mock.calls;
  expect(early[2]).toBeLessThanOrEqual(2.1);
  expect(late[1]).toBeGreaterThan(early[1]);
  expect(effect.fillRect).toHaveBeenCalledWith(expect.any(Number), 150, expect.any(Number), 151);
  act(() => frame(2000));
  expect(ctx.clearRect).not.toHaveBeenCalled();
  act(() => frame(2090));
  expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 400, 600);
  expect(paper.style.aspectRatio).toBe('');
  Object.defineProperties(board, { clientWidth: { value: 600 }, clientHeight: { value: 300 } });
  board.getBoundingClientRect = () => new DOMRect(0, 0, 600, 300);
  click('Extra bold');
  touch(board, 'pointerdown', 20, 20, 90);
  touch(board, 'pointerup', 300, 75, 100);
  expect(ctx).toMatchObject({ lineWidth: 26 });
  expect(paper.style.aspectRatio).toBe('600 / 300');
  click('Undo');
  click('Undo');
  expect(paper.style.aspectRatio).toBe('400 / 600');
  expect([board.width, board.height]).toEqual([400, 600]);
  board.getBoundingClientRect = () => new DOMRect(0, 0, 200, 300);
  click('Eraser');
  touch(board, 'pointerdown', 20, 40, 110);
  touch(board, 'pointermove', 30, 50, 120);
  expect(ring.getAttribute('transform')).toBe('translate(60 100) scale(60)');
  touch(board, 'pointerup', 30, 50, 130);
  expect(ctx).toMatchObject({ lineWidth: 120, globalCompositeOperation: 'destination-out' });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  click('Clear');
  expect(paper.querySelector('.whiteboard-sweep')).toBeNull();
  expect(paper.style.aspectRatio).toBe('');
  await act(async () => {});
});

it.each(['Pick up sleeve for Album', 'Open album and song details'])('shows artwork and notes together from %s', async (entry) => {
  const original = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  onTestFinished(() => { HTMLDialogElement.prototype.showModal = original; });
  const request = vi.fn(async (url: string) => {
    if (url.includes('sleeve=')) return Response.json({ format: 'Cassette', front: '/front', back: '/back' });
    if (url.includes('expanded=')) return Response.json({
      lookups: [{ source: 'Gemini', outcome: 'Notes found', at: 1798045200000, cached: true }],
      facts: [{ topic: 'Charts', text: 'The single charted for 12 weeks.', article: 'Song' }],
    });
    return Response.json({ credits: ['Produced by Sam'], moreAvailable: true });
  });
  vi.stubGlobal('fetch', request);
  await act(async () => root.render(<Sonos pending={false} send={vi.fn()} error="" state={{
    status: 'ready', rooms: [], transport: 'PLAYING', artist: 'Singer', title: 'Song', playbackContext: { album: 'Album' },
    trackKey: 'track', notesAvailable: true, sleeveAvailable: true,
  }} />));
  const click = async (label: string) => act(async () => {
    const button = [...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === label);
    button!.click();
  });
  const dialog = document.querySelector<HTMLDialogElement>('.sleeve-view')!;
  expect(dialog.open).toBe(false);
  expect(dialog.textContent).toContain('Produced by Sam');
  expect(request).toHaveBeenCalledTimes(2);
  await click(entry);
  expect(document.querySelector('.sleeve-view[open]')).toBe(dialog);
  expect(dialog.textContent).toContain('Cassette');
  expect(dialog.querySelector('.sleeve-story > :last-child')?.tagName).toBe('FOOTER');
  expect(dialog.querySelector('footer')?.textContent).toContain('Sonos, Cover Art Archive, MusicBrainz, Gemini, Wikipedia “Song”');
  expect(dialog.querySelector('footer time')?.getAttribute('datetime')).toBe('2026-12-23T17:00:00.000Z');
  expect(dialog.querySelector('footer')?.textContent).toContain('Gemini · Notes found');
  expect(dialog.querySelector('footer')?.textContent).toContain('Cached');
  expect(dialog.querySelector('.sleeve-columns')?.textContent).not.toContain('Wikipedia');
  await click('Show back');
  await click('Zoom in');
  expect(request).toHaveBeenCalledTimes(3);
  expect(dialog.textContent).toContain('Produced by Sam');
  expect(dialog.textContent).toContain('12 weeks');
  expect(dialog.querySelector('[data-zoom="true"] [data-back="true"]')).toBeTruthy();
  dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new Event('close')); };
  let finishFade!: () => void;
  const finished = new Promise<void>(resolve => { finishFade = resolve; });
  Object.defineProperty(dialog, 'getAnimations', { value: () => [{ transitionProperty: 'opacity', finished }] });
  const dismiss = dialog.querySelector<HTMLButtonElement>('header .ui-dialog-close')!;
  expect(dismiss.getAttribute('aria-label')).toBe('Close');
  await act(async () => dismiss.click());
  expect(dialog.open).toBe(true);
  expect(dialog.querySelector('[data-zoom="true"] [data-back="true"]')).toBeTruthy();
  await act(async () => finishFade());
  expect(dialog.open).toBe(false);
  await click(entry);
  expect(dialog.querySelector('[data-zoom="false"] [data-back="false"]')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(3);
});

it('opens song details from the notes card without a sleeve or album, then closes when stopped', async () => {
  const original = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  onTestFinished(() => { HTMLDialogElement.prototype.showModal = original; });
  const render = (transport: string) => act(async () => root.render(
    <Sonos pending={false} send={vi.fn()} showSleeves={false} error="" state={{
      status: 'ready', rooms: [], transport, artist: 'Singer', title: 'Song', playbackContext: { service: 'Radio' },
    }} />,
  ));
  await render('PLAYING');
  await act(async () => container.querySelector<HTMLButtonElement>('.sonos-notes button')!.click());
  const dialog = document.querySelector('.sleeve-view')!;
  expect(dialog.textContent).toContain('Singer');
  expect(dialog.textContent).toContain('Song');
  expect(dialog.textContent).toContain('Radio');
  expect(dialog.querySelector('.sleeve-artwork')).toBeNull();
  await render('STOPPED');
  expect(document.querySelector('.sleeve-view')).toBeNull();
});

it('opens and closes details during slow lookups and reuses only completed stories for the same track', async () => {
  const { showModal, close } = HTMLDialogElement.prototype;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
  onTestFinished(() => { Object.assign(HTMLDialogElement.prototype, { showModal, close }); });

  let resolveCredits!: (response: Response) => void;
  const credits = new Promise<Response>(resolve => { resolveCredits = resolve; });
  const reads: AbortSignal[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, { signal }: RequestInit) => {
    if (url.includes('sleeve=')) return new Promise<Response>(() => {});
    if (!url.includes('expanded=')) {
      if (url.includes('notes=one')) return credits;
      return Response.json({ moreAvailable: true });
    }
    reads.push(signal!);
    if (reads.length === 2) return Response.json({ facts: [{ topic: 'Artist', text: 'First story', article: 'Singer' }] });
    return new Promise<Response>(() => {});
  }));
  const render = (trackKey: string) => act(async () => root.render(
    <Sonos pending={false} send={vi.fn()} error="" state={{
      status: 'ready', rooms: [], transport: 'PLAYING', artist: 'Singer', title: trackKey, trackKey,
      playbackContext: { album: 'Album' }, notesAvailable: true, sleeveAvailable: true,
    }} />,
  ));
  const open = () => act(async () => container.querySelector<HTMLButtonElement>('.sonos-notes button')!.click());
  const dismiss = () => act(async () => document.querySelector<HTMLButtonElement>('.sleeve-view header button')!.click());
  const dialog = () => document.querySelector('dialog.sleeve-view[open]');
  await render('one');
  await open();
  expect(dialog()?.textContent).toContain('Singer');
  expect(dialog()?.querySelector('[aria-label="Loading recording credits"]')).toBeTruthy();
  expect(dialog()?.querySelector('[aria-label="Loading album artwork"]')).toBeTruthy();
  await act(async () => resolveCredits(Response.json({ moreAvailable: true, credits: ['Produced by Sam'] })));
  expect(dialog()?.textContent).toContain('Produced by Sam');
  expect(dialog()?.querySelector('[aria-label="Loading liner notes"]')).toBeTruthy();
  await dismiss();
  expect(dialog()).toBeNull();
  expect(reads[0].aborted).toBe(true);
  await open();
  expect(dialog()?.textContent).toContain('First story');
  await dismiss();
  await open();
  expect(dialog()?.textContent).toContain('First story');
  expect(dialog()?.querySelector('[aria-label="Loading liner notes"]')).toBeNull();
  expect(reads).toHaveLength(2);
  await render('two');
  expect(dialog()?.textContent).not.toContain('First story');
  expect(reads).toHaveLength(3);
});

it('rotates sourced stories with playback and distinguishes a peak from weeks at a position', async () => {
  const render = (elapsed: number) => act(async () => root.render(<LinerNotes
    track={{ status: 'ready', rooms: [], title: 'Song', artist: 'Singer', transport: 'PLAYING', progress: { elapsed, duration: 180 } }}
    notes={{ facts: [
      { topic: 'Charts', article: 'Song', text: 'The single peaked at number 6 on the UK chart.' },
      { topic: 'Charts', article: 'Song', text: 'It spent 12 weeks at number 6.' },
      { topic: 'Charts', article: 'Song', text: 'It charted for 24 weeks.' },
    ] }} />));
  const mark = () => container.querySelector('.story-mark')?.textContent;
  await render(0);
  expect(mark()).toBe('#6Peak');
  await render(18);
  expect(mark()).toBe('');
  expect(container.textContent).toContain('12 weeks at number 6');
  await render(36);
  expect(mark()).toBe('24Weeks');
  await render(54);
  expect(mark()).toBe('#6Peak');
});
