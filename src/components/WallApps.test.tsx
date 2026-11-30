// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultConfiguration } from '../domain/dashboard';
import { Weather } from '../modules/weather/Weather';
import { WallApps, type WallApp } from './WallApps';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function renderApps(active: WallApp = 'dashboard', keepDockOpen = true) {
  const onSwitch = vi.fn();
  act(() => root.render(
    <WallApps active={active} dashboard={<p>Dashboard sample</p>} letterBoard={<p>Board sample</p>}
      onSwitch={onSwitch} onSettings={() => {}} keepDockOpen={keepDockOpen} />,
  ));
  const viewport = container.querySelector<HTMLDivElement>('.wall-app-viewport')!;
  Object.defineProperties(viewport, {
    clientWidth: { value: 700 },
    setPointerCapture: { value: vi.fn() },
  });
  const content = viewport.querySelector('[data-position="active"] p')!;
  return { viewport, content, onSwitch };
}

function touch(target: Element, type: string, x: number, y: number, time: number) {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
  Object.defineProperties(event, {
    pointerId: { value: 1 },
    isPrimary: { value: true },
    pointerType: { value: 'touch' },
    timeStamp: { value: time },
  });
  act(() => { target.dispatchEvent(event); });
}

describe('wall app swipes', () => {
  it('continues after touch capture moves from the content to the viewport', () => {
    const { viewport, content, onSwitch } = renderApps();
    touch(content, 'pointerdown', 170, 100, 0);
    touch(content, 'pointermove', 145, 102, 60);
    expect(viewport.setPointerCapture).toHaveBeenCalledWith(1);
    touch(content, 'lostpointercapture', 145, 102, 60);
    touch(viewport, 'pointermove', 100, 112, 160);
    touch(viewport, 'pointerup', 100, 112, 340);
    expect(onSwitch).toHaveBeenCalledExactlyOnceWith('letter-board');
  });

  it('keeps a committed swipe when the finger drifts slightly before release', () => {
    const { viewport, content, onSwitch } = renderApps('letter-board');
    touch(content, 'pointerdown', 100, 100, 0);
    touch(content, 'pointermove', 120, 100, 60);
    touch(viewport, 'pointermove', 160, 111, 220);
    touch(viewport, 'pointerup', 149, 143, 360);
    expect(onSwitch).toHaveBeenCalledExactlyOnceWith('dashboard');
  });

  it('stays put after a deliberate reversal or loss of viewport capture', () => {
    const { viewport, content, onSwitch } = renderApps();
    touch(content, 'pointerdown', 170, 100, 0);
    touch(content, 'pointermove', 100, 100, 130);
    touch(viewport, 'pointerup', 145, 100, 220);

    touch(content, 'pointerdown', 170, 100, 400);
    touch(content, 'pointermove', 105, 100, 520);
    touch(viewport, 'lostpointercapture', 105, 100, 550);
    touch(viewport, 'pointerup', 100, 100, 580);
    expect(onSwitch).not.toHaveBeenCalled();
  });

  it.each([
    ['dashboard', -1, 'letter-board'],
    ['letter-board', 1, 'dashboard'],
  ] as const)('recognizes a diagonal swipe from %s after a small vertical start', (active, direction, destination) => {
    const { viewport, content, onSwitch } = renderApps(active);
    touch(content, 'pointerdown', 100, 100, 0);
    touch(content, 'pointermove', 100 + 8 * direction, 112, 40);
    expect(viewport.setPointerCapture).not.toHaveBeenCalled();
    touch(content, 'pointermove', 100 + 22 * direction, 120, 100);
    expect(viewport.setPointerCapture).toHaveBeenCalledWith(1);
    touch(viewport, 'pointermove', 100 + 62 * direction, 158, 240);
    touch(viewport, 'pointerup', 100 + 62 * direction, 158, 380);
    expect(onSwitch).toHaveBeenCalledExactlyOnceWith(destination);
  });

  it('keeps a vertical scroll from turning into an app swipe', () => {
    const { viewport, content, onSwitch } = renderApps();
    touch(content, 'pointerdown', 170, 100, 0);
    touch(content, 'pointermove', 165, 135, 80);
    touch(viewport, 'pointermove', 105, 150, 160);
    touch(viewport, 'pointerup', 100, 150, 220);
    expect(onSwitch).not.toHaveBeenCalled();
  });
});

describe('dock dismissal', () => {
  it('hides from a swipe starting on an app button and reopens from the lip', () => {
    const { onSwitch } = renderApps('dashboard', false);
    const dock = container.querySelector<HTMLDivElement>('.wall-dock-controls')!;
    const appButton = dock.querySelector('button')!;
    Object.defineProperty(dock, 'setPointerCapture', { value: vi.fn() });

    touch(appButton, 'pointerdown', 110, 100, 0);
    touch(appButton, 'pointermove', 112, 111, 50);
    expect(dock.setPointerCapture).toHaveBeenCalledWith(1);
    touch(appButton, 'lostpointercapture', 112, 111, 50);
    touch(dock, 'pointerup', 115, 135, 200);
    expect(dock.hasAttribute('inert')).toBe(true);
    expect(onSwitch).not.toHaveBeenCalled();

    const lip = container.querySelector<HTMLButtonElement>('.wall-dock-lip')!;
    act(() => { lip.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
    expect(dock.hasAttribute('inert')).toBe(false);
  });

  it('reveals a hidden dock on an upward swipe from the lip', () => {
    vi.useFakeTimers();
    try {
      renderApps('letter-board', false);
      const dock = container.querySelector('.wall-dock-controls')!;
      const lip = container.querySelector<HTMLButtonElement>('.wall-dock-lip')!;
      Object.defineProperty(lip, 'setPointerCapture', { value: vi.fn() });
      act(() => { vi.advanceTimersByTime(10_000); });
      expect(dock.hasAttribute('inert')).toBe(true);

      touch(lip, 'pointerdown', 35, 150, 0);
      touch(lip, 'pointermove', 35, 140, 60);
      touch(lip, 'pointerup', 36, 132, 110);
      act(() => { lip.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
      expect(dock.hasAttribute('inert')).toBe(true);

      touch(lip, 'pointerdown', 35, 150, 200);
      touch(lip, 'pointermove', 36, 130, 260);
      touch(lip, 'pointerup', 36, 110, 320);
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
