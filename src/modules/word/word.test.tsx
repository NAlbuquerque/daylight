// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { WallPageActivity } from '../../lib/wallPageActivity';
import { DailyWord } from './DailyWord';
import { readDeck, saveDeck, shuffle, skip } from './deck';
import { meanings } from './words';

it('covers a leap year with distinct words even with a skip every day', () => {
  let deck = shuffle();
  const seen = new Set<string>();
  for (let day = 0; day < 366; day++) {
    const first = deck[day];
    deck = skip(deck, day);
    expect(deck[day]).not.toBe(first);
    expect(meanings[deck[day]]).toBeTruthy();
    seen.add(deck[day]);
  }
  expect(seen.size).toBe(366);
});

it('remembers skips and advances at wall midnight, including after an inactive page', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2028-02-29T04:59:59Z'));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const deck = shuffle();
  saveDeck(2028, deck);
  const host = document.createElement('div');
  const root = createRoot(host);
  const render = (active: boolean) => act(() => root.render(
    <WallPageActivity.Provider value={active}><DailyWord timeZone="America/New_York" /></WallPageActivity.Provider>,
  ));
  const word = () => host.querySelector('h2')?.textContent;
  try {
    render(true);
    expect(word()).toBe(deck[58]);
    const toggle = host.querySelector<HTMLButtonElement>('[aria-label="Show skip button"]')!;
    const skipButton = () => host.querySelector<HTMLButtonElement>('[aria-label="Skip word"]');
    expect(skipButton()).toBeNull();
    act(() => toggle.click());
    expect(word()).toBe(deck[58]);
    expect(skipButton()?.textContent).toBe('');
    act(() => toggle.click());
    expect(skipButton()).toBeNull();
    act(() => toggle.click());
    act(() => skipButton()!.click());
    expect(skipButton()).toBeNull();
    expect(word()).toBe(deck[59]);
    expect(readDeck(2028, 58)[58]).toBe(deck[59]);
    act(() => vi.advanceTimersByTime(1000));
    expect(word()).toBe(deck[60]);
    render(false);
    act(() => vi.advanceTimersByTime(86400000));
    expect(word()).toBe(deck[60]);
    render(true);
    expect(word()).toBe(deck[61]);
  } finally {
    act(() => root.unmount());
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('updates an older shuffle without moving retained words through today', () => {
  try {
    localStorage.setItem('daylight.word', JSON.stringify({
      year: 2028, deck: ['guffaw', 'cluck', 'skedaddle', 'quack'],
    }));
    const updated = readDeck(2028, 2);
    expect(updated[0]).toBe('guffaw');
    expect(updated[2]).toBe('skedaddle');
    expect(updated.sort()).toEqual(Object.keys(meanings).sort());
  } finally {
    localStorage.clear();
  }
});
