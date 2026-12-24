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
  const request = vi.fn<typeof fetch>(async url => String(url).includes('prediction')
    ? new Response('image', { headers: { 'X-Forecast-Run': String(run + 3600000) } })
    : Response.json(String(url).endsWith('forecast')
    ? { status: 'ready', run, frames } : { status: 'offline' }));
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', request);
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:prediction';
    static revokeObjectURL = vi.fn();
  });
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
    expect(request.mock.calls[2][0]).toContain('time=' + frames[1]);
    expect(container.querySelector('img[src="blob:prediction"]')).not.toBeNull();
    expect(container.textContent).toContain('Model run · 10:00 PM');
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Radar timeline"] button')!.click());
    expect(container.querySelector('img[src*="prediction"]')).toBeNull();
    expect(container.textContent).toContain('Radar currently unavailable');
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('keeps the map and playback controls mounted while either timeline loads', async () => {
  const now = Date.parse('2026-12-22T18:00Z');
  const past = { status: 'ready', frames: [now - 600_000, now - 300_000] };
  const forecast = { status: 'ready', frames: [now + 900_000, now + 1_800_000], run: now - 7_200_000 };
  let respond: (response: Response) => void;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(past))
    .mockImplementation(() => new Promise(resolve => { respond = resolve; })));
  vi.useFakeTimers();
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => root.render(<WeatherRadar now={now} preferences={defaultConfiguration.regionalPreferences} />));
    const map = container.querySelector('.weather-radar-map')!;
    const slider = container.querySelector('input')!;
    const buttons = container.querySelectorAll<HTMLButtonElement>('[aria-label="Radar timeline"] button');
    for (const [button, data] of [[buttons[1], forecast], [buttons[0], past]] as const) {
      act(() => button.click());
      expect(container.querySelector('.weather-radar-map')).toBe(map);
      expect(map.querySelector('[aria-label="Loading radar"]')).not.toBeNull();
      expect(container.querySelector('input')).toBe(slider);
      expect(slider.disabled).toBe(true);
      await act(async () => respond(Response.json(data)));
      expect(container.querySelector('.weather-radar-map')).toBe(map);
      expect(slider.disabled).toBe(false);
    }
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('keeps frame and basemap failures inside the map through a frame retry', async () => {
  const now = Date.now();
  const decode = vi.fn().mockRejectedValueOnce(Error('Missing frame')).mockResolvedValue(undefined);
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', async () => Response.json({ status: 'ready', frames: [now - 300_000, now] }));
  vi.stubGlobal('Image', class {
    decode = decode;
    removeAttribute() {}
  });
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => root.render(<WeatherRadar now={now} preferences={defaultConfiguration.regionalPreferences} />));
    const map = container.querySelector('.weather-radar-map')!;
    const slider = container.querySelector('input');
    act(() => { map.querySelector('.weather-basemap')!.dispatchEvent(new Event('error')); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(map.textContent).toContain('Radar basemap unavailable');
    expect(map.textContent).toContain('The selected frame is unavailable');
    expect(container.querySelector('.weather-radar-readout [role="status"]')).toBeNull();
    await act(async () => map.querySelector('button')!.click());
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(map.textContent).not.toContain('Retry frame');
    expect(map.textContent).toContain('Radar basemap unavailable');
    expect(container.querySelector('input')).toBe(slider);
  } finally {
    act(() => root.unmount());
    context.mockRestore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
