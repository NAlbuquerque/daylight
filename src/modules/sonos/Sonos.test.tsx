// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Sonos, SonosCard } from './Sonos';
import { useSonos } from './useSonos';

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

it.each(['compact', 'vinyl'] as const)('keeps the %s dashboard controls on their own playback state during regrouping', async (layout) => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const playing = { status: 'ready', rooms: ['Kitchen'], transport: 'PLAYING', title: 'First track', artist: 'Artist' };
  let finishLoading!: (response: Response) => void;
  const nextGroup = new Promise<Response>((resolve) => { finishLoading = resolve; });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const query = new URL(url, 'http://localhost').searchParams;
    if (query.has('groupRooms')) return Response.json({ target: 'office' });
    if (query.get('target') === 'office') return nextGroup;
    return Response.json(playing);
  }));

  function Wall() {
    const sonos = useSonos(true, true, false);
    return <>
      <SonosCard layout={layout} state={sonos.dashboard} controls={sonos} />
      <button id="apply" onClick={() => void sonos.roomControls.applyRooms('kitchen', ['kitchen', 'office'], ['office'])} />
      <output>{sonos.state?.status === 'ready' ? sonos.state.transport : 'loading'}</output>
    </>;
  }

  try {
    await act(async () => root.render(<Wall />));
    expect(host.querySelector('output')?.textContent).toBe('PLAYING');
    await act(async () => host.querySelector<HTMLButtonElement>('#apply')!.click());
    expect(host.querySelector('output')?.textContent).toBe('loading');
    expect(host.querySelector('.sonos-play-toggle')?.getAttribute('aria-label')).toBe('Pause');
    await act(async () => finishLoading(Response.json({ ...playing, rooms: ['Office'], transport: 'PAUSED_PLAYBACK' })));
    expect(host.querySelector('output')?.textContent).toBe('PAUSED_PLAYBACK');
    expect(host.querySelector('.sonos-play-toggle')?.getAttribute('aria-label')).toBe('Pause');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
