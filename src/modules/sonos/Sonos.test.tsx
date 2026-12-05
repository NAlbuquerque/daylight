// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Sonos } from './Sonos';

vi.mock('embla-carousel-react', () => ({ default: () => [null, undefined] }));

it('can switch to a favorite playlist when the playback status is unavailable', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const play = vi.fn(async () => true);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    await act(async () => root.render(<Sonos state={{ status: 'unavailable' }} pending={false} error="" send={vi.fn()}
      favorites={{ list: { status: 'ready', items: [{ id: 'FV:2/1', title: 'Morning playlist', playable: true }] }, play }} />));
    const favorite = host.querySelector<HTMLButtonElement>('button[aria-label="Play Morning playlist"]');
    expect(favorite?.getAttribute('aria-disabled')).toBe('false');
    await act(async () => favorite?.click());
    expect(play).toHaveBeenCalledOnce();
    expect(play).toHaveBeenCalledWith('FV:2/1');
    expect(host.querySelector('button[aria-label="Starting Morning playlist"]')).not.toBeNull();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
