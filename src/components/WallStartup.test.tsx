// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { WallStartup } from './WallStartup';

function launch() {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  document.body.innerHTML = '<div><small></small></div><main id="root"></main>';
  const host = document.querySelector('small')!;
  const wall = document.querySelector('main')!;
  wall.inert = true;
  const root = createRoot(wall);
  const render = (Weather: string) => act(async () => {
    root.render(<WallStartup host={host} services={{ Dashboard: 'ready', Weather, Photos: false }} />);
  });
  return { host, wall, render, close: () => act(() => root.unmount()) };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it('waits for active services, reports the release and opens with errors', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ current: 'v1.2.3', latest: 'v1.3.0', available: true }));
  const { host, wall, render, close } = launch();
  await render('loading');
  expect(host.textContent).toContain('Version 1.2.3 · v1.3.0 available');
  expect(host.querySelector('progress')?.value).toBe(2);
  act(() => vi.advanceTimersByTime(4000));
  expect(wall.inert).toBe(true);
  await render('offline');
  act(() => vi.advanceTimersByTime(1200));
  expect(wall.inert).toBe(false);
  expect(host.isConnected).toBe(false);
  expect(wall.textContent).toContain('Unavailable at startup: Weather');
  close();
});

it('counts page load time toward the deadline even if updates hang', async () => {
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  const { wall, render, close } = launch();
  vi.advanceTimersByTime(3000);
  await render('loading');
  act(() => vi.advanceTimersByTime(6999));
  expect(wall.inert).toBe(true);
  act(() => vi.advanceTimersByTime(1));
  expect(wall.inert).toBe(false);
  expect(wall.textContent).toContain('Still loading: Weather, Updates');
  act(() => vi.advanceTimersByTime(8000));
  expect(wall.textContent).toBe('');
  close();
});
