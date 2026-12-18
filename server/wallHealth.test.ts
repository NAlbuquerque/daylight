import { expect, it, vi } from 'vitest';
import { openWallHealth } from './wallHealth.ts';

it('limits retries until the wall has been healthy for five minutes', () => {
  const log = vi.fn();
  const { report, check } = openWallHealth(log);
  const ready = new URLSearchParams('wall=ready&view=sonos');
  report(ready, 1000);
  expect(check(90_999, true, false)).toBe(false);
  expect(check(91_000, true, false)).toBe(true);
  expect(log).toHaveBeenCalledWith('error', expect.stringContaining('sonos'));
  expect(check(181_000, true, false)).toBe(true);
  expect(check(271_000, true, false)).toBe(false);
  expect(check(361_000, true, false)).toBe(false);
  expect(log).toHaveBeenCalledTimes(3);
  for (let now = 400_000; now <= 700_000; now += 15_000) report(ready, now);
  expect(log).toHaveBeenLastCalledWith('info', expect.stringContaining('responding again'));
  expect(check(790_000, true, false)).toBe(true);
});

it('allows startup and manual retries, and never restarts a window or legacy launcher', () => {
  const log = vi.fn();
  const { report, check } = openWallHealth(log);
  expect(check(1000, true, false)).toBe(false);
  expect(check(100_000, false, false)).toBe(false);
  expect(check(100_100, true, true)).toBe(false);
  expect(log).toHaveBeenCalledWith('error', expect.stringContaining('exited unexpectedly'));
  report(new URLSearchParams('wall=paused&view=wall'), 180_000);
  expect(check(200_000, true, false)).toBe(false);
});

it('rejects unstructured reports and throttles nonfatal errors', () => {
  const log = vi.fn();
  const { report } = openWallHealth(log);
  for (const query of ['wall=render&view=private', 'wall=other&view=wall', 'wall=render&view=wall&detail=private']) {
    expect(report(new URLSearchParams(query), 1000)).toBe(false);
  }
  const warning = new URLSearchParams('wall=exception&view=sonos&detail=TypeError+App-abc.js:1:20');
  report(warning, 2000);
  report(warning, 3000);
  expect(log).toHaveBeenCalledExactlyOnceWith('warning', expect.stringContaining('TypeError App-abc.js:1:20'));
  report(new URLSearchParams('wall=render-paused&view=wall'), 4000);
  expect(log).toHaveBeenLastCalledWith('error', expect.stringContaining('paused'));
});
