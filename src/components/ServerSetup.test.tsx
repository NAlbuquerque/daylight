// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ServerSetup } from './ServerSetup';

it.each([true, false])('applies music choices after authorization and refreshes stale settings (phone %s)', async phone => {
  const music = {
    revision: 2, overrides: { gemini: 'default', musicBrainz: 'default' },
    defaults: { gemini: false, musicBrainz: false }, available: { gemini: true, musicBrainz: false },
  };
  const saved = { ...music, revision: 3, overrides: { ...music.overrides, gemini: 'on' } };
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ setup: [], music }))
    .mockResolvedValueOnce(Response.json(saved))
    .mockResolvedValueOnce(Response.json({ latest: { ...saved, revision: 4 }, error: 'Review changes.' }, { status: 409 }));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', request);
  const authorize = vi.fn<(action: () => void) => void>();
  const container = document.createElement('div');
  const root = createRoot(container);
  const buttons = (label: string) => [...container.querySelectorAll('button')].filter(b => b.textContent === label);
  try {
    await act(async () => root.render(<ServerSetup phone={phone}
      admin={{ configured: true, unlocked: false, requestUnlock: vi.fn(), authorize, lock: vi.fn(), error: '' }} />));
    expect(buttons('On')[1].disabled).toBe(true);
    expect(buttons('Default')[0].getAttribute('aria-pressed')).toBe('true');
    const apply = buttons('Apply music settings')[0];
    expect(apply.disabled).toBe(true);
    act(() => buttons('On')[0].click());
    act(() => apply.click());
    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => authorize.mock.calls[0][0]());
    expect(request).toHaveBeenLastCalledWith('/api/music-settings', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ revision: 2, overrides: saved.overrides }),
    }));
    expect(container.textContent).toContain('Currently on');
    expect(apply.disabled).toBe(true);
    act(() => buttons('Off')[0].click());
    act(() => apply.click());
    await act(async () => authorize.mock.calls[1][0]());
    expect(buttons('On')[0].getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('Review changes.');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
