// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { GamesPreview } from './GamesPreview';

it('shows counts, retries while visible, and stops after closing', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ library: { systems: 8, games: 1234, partial: false } }))
    .mockResolvedValueOnce(Response.json({ library: null }));
  vi.stubGlobal('fetch', fetcher);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => root.render(<GamesPreview />));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('1,234');
    expect(container.textContent).toContain('Systems');
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/assets/arcade-launch.jpg');
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(container.textContent).toContain('Library counts unavailable');
    await act(async () => root.unmount());
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('renders artwork tiles and filters favorites by system without triggering a reboot', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetcher = vi.fn(async () => Response.json({ library: {
    systems: 2, games: 20, partial: false, favoriteCount: 2,
    favorites: [
      { id: 'a', name: 'Star Patrol', system: 'nes', image: '/api/games-artwork?id=a' },
      { id: 'b', name: 'Sunset Circuit', system: 'arcade' },
    ],
    systemList: [{ id: 'nes', name: 'Nintendo', games: 10 }, { id: 'arcade', name: 'Arcade', games: 10 }],
  } }));
  vi.stubGlobal('fetch', fetcher);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => root.render(<GamesPreview />));
    expect(container.querySelector('button[aria-label="Play Star Patrol"] img')).not.toBeNull();
    expect(container.querySelectorAll('.games-tile')).toHaveLength(4);
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Filter favorites by Nintendo"]')!.click());
    expect(container.querySelector('button[aria-label="Play Sunset Circuit"]')).toBeNull();
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Play Star Patrol"]')!.click());
    expect(container.textContent).toContain('Direct play requires');
    expect(fetcher).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('confirms a specific favorite before requesting direct play', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const onPlay = vi.fn();
  vi.stubGlobal('fetch', async () => Response.json({ library: {
    systems: 1, games: 1, partial: false, directPlay: true,
    favorites: [{ id: 'abc', name: 'Star Patrol', system: 'nes' }],
  } }));
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => root.render(<GamesPreview onPlay={onPlay} />));
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Play Star Patrol"]')!.click());
    expect(onPlay).not.toHaveBeenCalled();
    await act(async () => container.querySelector<HTMLButtonElement>('.games-selection button')!.click());
    expect(onPlay).toHaveBeenCalledWith('abc');
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
