import { afterEach, expect, it, vi } from 'vitest';
import { castLog } from './cast-log.ts';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup() {
  vi.useFakeTimers();
  const output = vi.spyOn(console, 'info').mockImplementation(() => {});
  const warn = vi.fn();
  const log = castLog(warn);
  log.start(0);
  const playing = (position: number) => log.report({ status: 'playing', position, volume: 80, muted: false }, position + 1);
  return { log, warn, output, playing };
}

it('reports a silent player once, records recovery and cancels timers on pause or close', () => {
  const { log, warn, output, playing } = setup();
  playing(0);
  vi.advanceTimersByTime(15_000);
  expect(warn).toHaveBeenCalledExactlyOnceWith('YouTube Cast #1 — no playback progress.');
  playing(15);
  expect(output).toHaveBeenLastCalledWith('[cast]', expect.stringContaining('"resumedReports":true'));
  vi.advanceTimersByTime(10_000);
  expect(warn).toHaveBeenCalledTimes(1);
  log.report({ status: 'paused', position: 15, volume: 80, muted: false }, 17);
  vi.advanceTimersByTime(70_000);
  log.start(10);
  log.stop('wall closed playback');
  vi.advanceTimersByTime(15_000);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it('samples steady playback and distinguishes commanded seeks from unexpected jumps', () => {
  const { log, warn, output, playing } = setup();
  playing(0);
  for (let second = 1; second <= 30; second++) {
    vi.advanceTimersByTime(1000);
    playing(second);
  }
  expect(output).toHaveBeenCalledTimes(3);
  log.command('receiver', { action: 'seek', seconds: 120 }, 'sent');
  playing(120);
  expect(warn).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1000);
  playing(130);
  expect(output).toHaveBeenLastCalledWith('[cast]', expect.stringContaining('"driftSeconds":9'));
  expect(warn).toHaveBeenCalledExactlyOnceWith('YouTube Cast #1 — position jump.');
  log.report(null, 132);
});

it('links a late sender disconnect to the last closed session', () => {
  const { log, output } = setup();
  log.stop('receiver closed playback');
  log.event('sender lost');
  expect(output).toHaveBeenLastCalledWith('[cast]', expect.stringContaining('"lastSession":1'));
});
