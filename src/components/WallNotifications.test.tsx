// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultConfiguration } from '../domain/dashboard';
import type { CalendarSnapshot } from '../modules/today/events';
import { WallNotifications } from './WallNotifications';

const props = { preferences: defaultConfiguration.regionalPreferences, travelEnabled: true };
const host = document.createElement('div');
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-17T15:00:00Z'));
  localStorage.clear();
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('schedules advance reminders, remembers dismissals and expires at local midnight', () => {
  const bins = { id: 'bins', title: 'Recycling', calendar: 'home', allDay: true, startsAt: '2026-12-18',
    endsAt: '2026-12-19', alertAt: '2026-12-17T15:01:00Z' };
  const calendar: CalendarSnapshot = { calendars: [], data: { status: 'ready', events: [] },
    week: { fromDate: '2026-12-18', events: [bins, { ...bins, id: 'trash', title: 'Trash' }] } };
  const view = <WallNotifications {...props} calendar={calendar} />;
  act(() => root.render(view));
  expect(host.textContent).toBe('');
  act(() => vi.advanceTimersByTime(60000));
  expect(host.textContent).toContain('Recycling');
  act(() => host.querySelector('button')!.click());
  act(() => root.render(null));
  act(() => root.render(view));
  expect(host.textContent).not.toContain('Recycling');
  expect(host.textContent).toContain('Trash');
  act(() => vi.advanceTimersByTime(Date.parse('2026-12-19T05:00:00Z') - Date.now()));
  expect(host.textContent).toBe('');
});

it('retains a departure until the event ends even after route polling moves on', () => {
  const calendar: CalendarSnapshot = { calendars: [], travelCalendars: ['home'], data: { status: 'ready',
    events: [{ id: 'game', title: 'Game', calendar: 'home', startsAt: '2026-12-17T15:15:00Z', endsAt: '2026-12-17T16:00:00Z' }] } };
  const travel = { eventId: 'game', leaveBy: '2026-12-17T15:00:00Z', minutes: 15 };
  act(() => root.render(<WallNotifications {...props} calendar={calendar} travel={travel} />));
  act(() => root.render(<WallNotifications {...props} calendar={calendar} />));
  expect(host.textContent).toContain('Time to leave');
  act(() => vi.advanceTimersByTime(3600000));
  expect(host.textContent).toBe('');
});

it('keeps a track visible inside the saver dialog for the configured duration', () => {
  const dialog = document.createElement('dialog');
  const play = (title: string, overlayHost?: HTMLDialogElement) => act(() => root.render(
    <WallNotifications {...props} overlayHost={overlayHost} durationMs={15_000}
      sonos={{ status: 'ready', title, artist: 'Artist', transport: 'PLAYING', rooms: [] }} />));
  play('First');
  play('Second', dialog);
  act(() => vi.advanceTimersByTime(14_999));
  expect(dialog.textContent).toContain('Second');
  expect(host.textContent).toBe('');
  act(() => vi.advanceTimersByTime(1));
  expect(dialog.textContent).toBe('');
});

it('announces only new playing tracks and does not extend the toast on refresh', () => {
  function play(title: string) {
    act(() => root.render(<WallNotifications {...props} sonos={{ status: 'ready', title,
      transport: 'PLAYING', artist: 'Artist', rooms: [], artwork: '/cover' }} />));
  }
  play('First');
  expect(host.textContent).toBe('');
  play('Second');
  expect(host.textContent).toContain('Second');
  expect(host.querySelector('img')?.getAttribute('src')).toBe('/cover');
  act(() => vi.advanceTimersByTime(4000));
  play('Second');
  act(() => vi.advanceTimersByTime(2000));
  expect(host.textContent).toBe('');
});

it('clears track alerts in Sonos and resumes on the next change without hiding reminders', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  function render(title?: string) {
    act(() => root.render(<WallNotifications {...props} calendar={reminder} sonos={title ? {
      status: 'ready', title, transport: 'PLAYING', artist: 'Artist', rooms: [],
    } : undefined} />));
  }
  render('First');
  render('Second');
  expect(host.textContent).toContain('Second');
  render();
  expect(host.textContent).not.toContain('Now playing');
  expect(host.textContent).toContain('Recycling');
  render('Third');
  expect(host.textContent).not.toContain('Now playing');
  render('Fourth');
  expect(host.textContent).toContain('Fourth');
});

function gesture(card: HTMLElement, x: number, y: number, cancel = false) {
  card.setPointerCapture = vi.fn();
  function send(type: string, clientX: number, clientY: number) {
    const event = new MouseEvent(type, { bubbles: true, clientX, clientY });
    Object.assign(event, { pointerId: 1, isPrimary: true });
    act(() => { card.dispatchEvent(event); });
  }
  send('pointerdown', 150, 80);
  send('pointermove', 150 + x, 80 + y);
  send(cancel ? 'pointercancel' : 'pointerup', 150 + x, 80 + y);
}

const reminder: CalendarSnapshot = { calendars: [], data: { status: 'ready', events: [
  { id: 'bins', title: 'Recycling', calendar: 'home', allDay: true, startsAt: '2026-12-17', alertAt: '2026-12-17T14:00:00Z' },
] } };

function finishExit() {
  const row = host.querySelector('[data-exiting="true"]')!;
  expect(row.hasAttribute('inert')).toBe(true);
  const event = Object.assign(new Event('animationend', { bubbles: true }), { animationName: 'notice-collapse' });
  act(() => { row.dispatchEvent(event); });
  expect(host.querySelector('article')).toBeNull();
}

it.each([-120, 120])('animates a swipe of %i pixels and remembers the dismissal', (x) => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const view = <WallNotifications {...props} calendar={reminder} />;
  act(() => root.render(view));
  const card = host.querySelector('article')!;
  gesture(card, x, 3);
  expect(card.style.getPropertyValue('--exit-x')).toBe(x < 0 ? '-110%' : '110%');
  finishExit();
  act(() => root.render(null));
  act(() => root.render(view));
  expect(host.textContent).toBe('');
});

it('ignores vertical, canceled and short gestures and respects reduced motion', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  act(() => root.render(<WallNotifications {...props} calendar={reminder} />));
  const card = host.querySelector('article')!;
  gesture(card, 100, 140);
  gesture(card, 120, 0, true);
  gesture(card, -20, 0);
  expect(card.style.getPropertyValue('--drag-x')).toBe('');
  expect(host.querySelector('article')).toBe(card);
  gesture(card, -120, 0);
  expect(host.textContent).toBe('');
});

it('animates automatic track expiry', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  for (const title of ['One', 'Two']) {
    act(() => root.render(<WallNotifications {...props} sonos={{ status: 'ready', title,
      transport: 'PLAYING', artist: 'Artist', rooms: [] }} />));
  }
  act(() => vi.advanceTimersByTime(6000));
  finishExit();
});

it('allows a shorter delivery alert', () => {
  const at = Date.now();
  act(() => root.render(<WallNotifications {...props} durationMs={3000} delivery={{ at, notice: at, image: false }} />));
  expect(host.textContent).toContain('Package delivered');
  act(() => vi.advanceTimersByTime(3000));
  expect(host.textContent).toBe('');
});

it('opens delivery alerts once, updates artwork without restarting the ten seconds and skips historical packages', () => {
  const onCamera = vi.fn();
  const at = Date.now();
  function show(time: number, image = false, notice?: number) {
    act(() => root.render(<WallNotifications {...props} onCamera={onCamera} delivery={{ at: time, image, notice }} />));
  }
  show(at);
  expect(host.textContent).toBe('');
  show(at, false, at);
  expect(host.textContent).toContain('Package delivered');
  act(() => vi.advanceTimersByTime(6000));
  show(at, true, at);
  expect(host.querySelector('img')?.src).toContain('camera-feed=delivery');
  act(() => vi.advanceTimersByTime(4000));
  expect(host.textContent).toBe('');
  show(at + 10000, false, Date.now());
  act(() => host.querySelector<HTMLButtonElement>('.notice-open')!.click());
  expect(onCamera).toHaveBeenCalledOnce();
  expect(host.textContent).toBe('');
});

it('keeps overdue occurrences and new arrivals independently actionable without duplicating normal alerts', async () => {
  const dismiss = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  const make = (id: string, day: string) => ({
    id, title: 'Recycling', calendar: 'home', startsAt: day, alertAt: day + 'T12:00:00Z',
  });
  const pending = [make('a', '2026-12-09'), make('b', '2026-12-16'), make('c', '2026-12-17')];
  const render = (reminders: typeof pending) => act(() => root.render(<WallNotifications {...props}
    delivery={{ at: Date.now(), notice: Date.now(), image: false }} dismissReminder={dismiss}
    calendar={{ calendars: [{ id: 'home', label: 'Home', color: '#ffffff' }], reminders,
      data: { status: 'ready', events: [{ ...pending[2], allDay: true, persistent: true }] } }} />));
  render(pending);
  expect(host.textContent).toContain('Package delivered');
  expect(host.textContent).toContain('View all (4)');
  expect(host.textContent).not.toContain('Calendar');
  const button = () => host.querySelector<HTMLButtonElement>('.notice-pending button')!;
  const first = button();
  gesture(first.closest('article')!, 130, 0);
  expect(dismiss).not.toHaveBeenCalled();
  act(() => host.querySelector<HTMLButtonElement>('.notice-toggle')!.click());
  expect(host.querySelectorAll('.notice-pending')).toHaveLength(3);
  render([...pending, { ...make('d', '2026-12-18'), alertAt: '2026-12-17T14:55:00Z' }]);
  expect(button()).toBe(first);
  await act(async () => first.click());
  expect(dismiss).toHaveBeenCalledWith('c');
  expect(first.textContent).toBe('Retry');
  await act(async () => first.click());
  expect(dismiss).toHaveBeenCalledTimes(2);
  render(pending.slice(0, 2));
  expect(host.querySelectorAll('.notice-pending')).toHaveLength(2);
  expect(host.textContent).toContain('Dec 9');
});

it('starts an upcoming persistent reminder on time and retains it across midnight and temporary alert expiry', () => {
  const now = Date.now();
  const dialog = document.createElement('dialog');
  const calendar: CalendarSnapshot = { calendars: [], data: { status: 'ready', events: [], unavailable: ['home'] },
    reminders: [{ id: 'id', title: 'Trash', calendar: 'home', startsAt: '2026-12-17', alertAt: new Date(now + 5000).toISOString() }] };
  act(() => root.render(<WallNotifications {...props} calendar={calendar} overlayHost={dialog}
    delivery={{ at: now, notice: now, image: false }} />));
  expect(dialog.textContent).not.toContain('Trash');
  act(() => vi.advanceTimersByTime(5000));
  expect(dialog.textContent).toContain('Trash');
  expect(dialog.textContent).toContain('Package delivered');
  act(() => vi.advanceTimersByTime(86400000));
  expect(dialog.textContent).not.toContain('Package delivered');
  expect(dialog.textContent).toContain('Trash');
  expect(dialog.textContent).toContain('Last known');
});
