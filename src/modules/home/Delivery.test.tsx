// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { defaultConfiguration } from '../../domain/dashboard';
import { useWallIdle } from '../../lib/useWallIdle';
import { WallNotifications } from '../../components/WallNotifications';
import { HomeApp } from './HomeApp';
import { HomeCard } from './HomeCard';
import type { Delivery } from './types';

it('wakes for a new package and keeps the Home controls after the banner expires', () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const open = vi.fn();
  const collect = vi.fn();
  const preferences = defaultConfiguration.regionalPreferences;
  function Wall({ delivery }: { delivery?: Delivery }) {
    const idle = useWallIdle(60_000, delivery?.notice && delivery.notice + 10_000);
    const door = { status: { sensors: {}, delivery }, open, collect, failed: false };
    if (idle.active) return <>Screen saver</>;
    return <>
      <WallNotifications delivery={delivery} preferences={preferences} travelEnabled={false} persist={false} />
      <HomeCard door={door} preferences={preferences} />
      <HomeApp door={door} preferences={preferences} controls={{ pending: false, error: '', setLights: vi.fn() }} />
    </>;
  }
  try {
    act(() => root.render(<Wall />));
    act(() => vi.advanceTimersByTime(60_000));
    const at = Date.now();
    act(() => root.render(<Wall delivery={{ at: at - 60_000, image: false }} />));
    expect(host.textContent).toBe('Screen saver');
    act(() => root.render(<Wall delivery={{ at, notice: at, image: false }} />));
    expect(host.textContent).toContain('Package delivered');
    act(() => vi.advanceTimersByTime(10_000));
    expect(host.textContent).not.toContain('Package delivered');
    act(() => host.querySelector<HTMLButtonElement>('.home-package')!.click());
    expect(open).toHaveBeenCalledOnce();
    act(() => host.querySelector<HTMLButtonElement>('.door-delivery button')!.click());
    expect(collect).toHaveBeenCalledOnce();
    act(() => root.render(<Wall />));
    expect(host.querySelector('.home-package, .door-delivery')).toBeNull();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
