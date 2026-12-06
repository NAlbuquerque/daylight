// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { KioskControl } from './KioskControl';

it('shows recovery guidance and restores the exit button when the Pi launcher reports in', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ switching: false }))
    .mockResolvedValueOnce(Response.json({ mode: 'kiosk', switching: false }));
  vi.stubGlobal('fetch', request);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(<KioskControl admin={{ configured: false, unlocked: false, requestUnlock: vi.fn(),
        authorize: vi.fn(), lock: vi.fn(), error: '' }} />);
    });
    expect(container.textContent).toContain('Kiosk launcher unavailable');
    expect(container.querySelector('button')).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(request).toHaveBeenCalledTimes(2);
    expect(container.querySelector('button')?.textContent).toBe('Exit kiosk mode');
    expect(container.textContent).not.toContain('Kiosk launcher unavailable');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
