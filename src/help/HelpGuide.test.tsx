// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { previews, tour } from '../../website/src/tour';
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

it('opens the wall tour, links previews to their instructions and resets on close', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const scroll = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = vi.fn();
  try {
    act(() => root.render(<HelpGuide tour />));
    const dialog = container.querySelector('dialog')!;
    dialog.showModal = () => { dialog.open = true; };
    const click = (label: string) => {
      const button = [...container.querySelectorAll('button')].find(item => item.textContent?.trim() === label || item.getAttribute('aria-label') === label)!;
      act(() => button.click());
    };
    click('Help');
    expect(dialog.querySelector('.reader-body')).toBeNull();
    for (const feature of tour) {
      click(feature.name);
      click(`Read the guide for ${feature.name}`);
      expect(document.activeElement?.textContent).toBe(guideTopics.find(topic => topic.id === feature.id)!.title);
      click('Feature tour');
      expect([...dialog.querySelectorAll('.tour-screen')].map(image => image.getAttribute('alt'))).toContain(feature.alt);
    }
    click('Help manual');
    expect(dialog.querySelector('article h2')?.textContent).toBe('Getting started');
    act(() => { dialog.dispatchEvent(new Event('close')); });
    click('Help');
    expect(dialog.querySelector('.tour-features img')?.getAttribute('alt')).toBe(previews.calendar.alt);
  } finally {
    HTMLElement.prototype.scrollIntoView = scroll;
    act(() => root.unmount());
    container.remove();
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
