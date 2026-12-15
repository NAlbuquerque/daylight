// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { HelpGuide } from './HelpGuide';
import { guideTopics } from './guide';
import { ReleaseHistory } from '../components/ReleaseHistory';

it('makes every guide topic accessible once across the full-screen chapters', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    act(() => root.render(<HelpGuide />));
    const dialog = container.querySelector('dialog')!;
    dialog.showModal = () => { dialog.open = true; };
    act(() => container.querySelector('button')!.click());
    expect(dialog.open).toBe(true);
    const topics: string[] = [];
    for (const chapter of container.querySelectorAll<HTMLButtonElement>('nav button')) {
      act(() => chapter.click());
      topics.push(...Array.from(dialog.querySelectorAll('article h3'), (title) => title.textContent!));
    }
    expect(topics.sort()).toEqual(guideTopics.map(({ title }) => title).sort());
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('loads history on demand and opens the installed version even if a newer one exists', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetcher = vi.fn(async () => Response.json({
    current: 'v1.0.0', more: false, releases: [{ tag: 'v1.0.1', notes: '' }, { tag: 'v1.0.0', notes: '' }],
  }));
  vi.stubGlobal('fetch', fetcher);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    act(() => root.render(<ReleaseHistory />));
    const dialog = container.querySelector('dialog')!;
    dialog.showModal = () => { dialog.open = true; };
    expect(fetcher).not.toHaveBeenCalled();
    await act(async () => { container.querySelector('button')!.click(); });
    expect(dialog.querySelector('article h2')?.textContent).toBe('Daylight v1.0.0');
    act(() => dialog.querySelector<HTMLButtonElement>('nav button')!.click());
    expect(dialog.querySelector('article h2')?.textContent).toBe('Daylight v1.0.1');
    expect(fetcher).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
