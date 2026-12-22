// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { defaultConfiguration } from '../../domain/dashboard';
import { WeatherRadar } from './WeatherRadar';

it('opens the right forecast frame from an arrival time even when past radar is offline', async () => {
  const now = Date.parse('2026-12-22T23:31Z');
  const frames = [Date.parse('2026-12-22T23:45Z'), Date.parse('2026-12-23T00:00Z')];
  const run = Date.parse('2026-12-22T21:00Z');
  const request = vi.fn<typeof fetch>(async url => Response.json(String(url).endsWith('forecast')
    ? { status: 'ready', run, frames } : { status: 'offline' }));
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', request);
  vi.stubGlobal('Image', class {
    decode() { return Promise.resolve(); }
    removeAttribute() {}
  });
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => root.render(<WeatherRadar now={now} current="cloudy"
      preferences={{ ...defaultConfiguration.regionalPreferences, timeZone: 'UTC', locale: 'en-US', timeFormat: '12h' }}
      outlook={[{ time: frames[0], condition: 'cloudy' }, { time: frames[1], condition: 'rain' }]} />));
    expect(request).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('Radar currently unavailable');
    const shortcut = container.querySelector<HTMLButtonElement>('.weather-arrival')!;
    expect(shortcut.textContent).toContain('Rain possible here around Wed 12:00 AM');
    await act(async () => shortcut.click());
    await act(async () => { await vi.advanceTimersByTimeAsync(160); });
    expect(request.mock.calls[1][0]).toBe('/api/weather?radar=forecast');
    expect(container.querySelector('input')?.value).toBe('1');
    expect(container.querySelector('time')?.textContent).toContain('Forecast · Wed 12:00 AM');
    expect(container.querySelector('img[src*="prediction"]')?.getAttribute('src')).toContain('time=' + frames[1]);
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Radar timeline"] button')!.click());
    expect(container.querySelector('img[src*="prediction"]')).toBeNull();
    expect(container.textContent).toContain('Radar currently unavailable');
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
