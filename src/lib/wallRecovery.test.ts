// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { watchWall } from './wallRecovery';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  document.body.replaceChildren();
});

function setup() {
  vi.useFakeTimers();
  const request = vi.fn(async () => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', request);
  const root = document.createElement('div');
  document.body.append(root);
  const reload = vi.fn();
  const fail = watchWall(root, reload);
  return { request, root, reload, fail };
}

it('reports a render failure without private text, retries once, then offers manual recovery', () => {
  const { request, root, reload, fail } = setup();
  history.replaceState(null, '', '/?view=sonos&key=secret');
  const error = new TypeError('Private track');
  error.stack = 'TypeError: Private track\n at player (http://localhost/assets/App-abc.js:1:234)';
  fail('render', error);
  fail('empty');
  expect(request).toHaveBeenCalledExactlyOnceWith('/api/kiosk?wall=render&view=sonos&detail=TypeError+App-abc.js%3A1%3A234',
    expect.objectContaining({ method: 'POST', keepalive: true }));
  vi.advanceTimersByTime(3000);
  expect(reload).toHaveBeenCalledOnce();
  vi.clearAllTimers();
  document.body.replaceChildren(root);
  watchWall(root, reload)('startup');
  vi.advanceTimersByTime(90_000);
  expect(reload).toHaveBeenCalledOnce();
  expect(request).toHaveBeenLastCalledWith(expect.stringContaining('wall=paused'), expect.anything());
  document.querySelector('button')!.click();
  expect(reload).toHaveBeenCalledTimes(2);
});

it('detects an empty wall after a successful mount even if reporting fails', () => {
  const { request, root, reload } = setup();
  request.mockRejectedValue(new Error('offline'));
  root.innerHTML = '<main class="wall-app-shell"></main>';
  vi.advanceTimersByTime(15_000);
  expect(request).toHaveBeenCalledWith(expect.stringContaining('wall=ready'), expect.anything());
  root.replaceChildren();
  vi.advanceTimersByTime(18_000);
  expect(request).toHaveBeenLastCalledWith(expect.stringContaining('wall=empty'), expect.anything());
  expect(reload).toHaveBeenCalledOnce();
});

it('gives startup time to finish before recovery', () => {
  const { request, reload } = setup();
  vi.advanceTimersByTime(29_999);
  expect(request).not.toHaveBeenCalled();
  vi.advanceTimersByTime(3001);
  expect(request).toHaveBeenCalledWith(expect.stringContaining('wall=startup'), expect.anything());
  expect(reload).toHaveBeenCalledOnce();
});

it('keeps the full-screen party running across wall health checks', () => {
  const { request, root, reload } = setup();
  root.innerHTML = '<main class="party-wall"></main>';
  vi.advanceTimersByTime(60_000);
  expect(request).toHaveBeenLastCalledWith(expect.stringContaining('wall=ready'), expect.anything());
  expect(reload).not.toHaveBeenCalled();
});
