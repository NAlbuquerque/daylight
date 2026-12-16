// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultConfiguration } from '../domain/dashboard';
import { WallPageActivity } from '../lib/wallPageActivity';
import { useHomeAssistant } from '../modules/home/useHomeAssistant';
import { useSonos } from '../modules/sonos/useSonos';
import { useWeather } from '../modules/weather/useWeather';
import { Dashboard } from './Dashboard';

const configuration = {
  ...defaultConfiguration,
  modules: defaultConfiguration.modules.map(module => ({
    ...module, enabled: ['home', 'sonos', 'time-weather', 'weather'].includes(module.id),
  })),
};

function Wall({ active }: { active: boolean }) {
  const home = useHomeAssistant(active);
  const sonos = useSonos(active);
  const weather = useWeather();
  return <WallPageActivity value={active}>
    <Dashboard configuration={configuration} home={home.snapshot} homeControls={home}
      sonos={sonos.dashboard} sonosControls={sonos} sonosFavorites={sonos.favorites}
      weather={weather} layoutLocked={false} onChange={() => {}} />
  </WallPageActivity>;
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const show = (active: boolean) => act(async () => root.render(<Wall active={active} />));
const request = vi.fn<typeof fetch>();
function connected(name: string) {
  request.mockImplementation(async url => {
    switch (url) {
      case '/api/weather': return Response.json({ status: 'ready', current: 12, high: 15, condition: 'sunny' });
      case '/api/home-assistant': return Response.json({ status: 'ready', readings: [],
        lights: [{ id: 'light.hall', name: name + ' light', on: true }] });
      case '/api/sonos?favorites': return Response.json({ status: 'ready', items: [] });
      case '/api/sonos': return Response.json({ status: 'ready', rooms: [], transport: 'PLAYING', title: name + ' song', artist: '' });
      default: throw new Error(String(url));
    }
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', request.mockReset());
  host = document.createElement('div');
  root = createRoot(host);
  connected('First');
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('keeps recent cards through a game and failed refresh, then recovers on the normal polls', async () => {
  await show(true);
  await show(false);
  request.mockClear().mockRejectedValue(new Error('offline'));
  await act(async () => vi.advanceTimersByTimeAsync(120_000));
  expect(request.mock.calls.map(([url]) => url)).toEqual(['/api/weather']);
  await show(true);
  expect(host.textContent).toContain('First light');
  expect(host.textContent).toContain('First song');
  expect(host.textContent).toContain('Sunny');
  expect(host.querySelectorAll('.module-stale')).toHaveLength(4);
  expect(host.querySelector('.home-light-toggle')?.getAttribute('aria-disabled')).toBe('true');
  connected('Second');
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(host.textContent).toContain('Second light');
  expect(host.textContent).toContain('Second song');
  expect(host.querySelector('.module-stale')).toBeNull();
  expect(host.querySelector('.home-light-toggle')?.getAttribute('aria-disabled')).toBe('false');
});

it('discards private data on denied access even if the following refresh fails', async () => {
  await show(true);
  await show(false);
  request.mockImplementation(async () => new Response(null, { status: 403 }));
  await show(true);
  expect(host.textContent).not.toContain('First');
  await show(false);
  request.mockRejectedValue(new Error('offline'));
  await show(true);
  expect(host.textContent).not.toContain('First');
  expect(host.querySelector('.module-stale')).toBeNull();
});
