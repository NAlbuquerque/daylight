// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Trivia } from './Trivia';
import { popCulture, worldEvents } from './triviaDeck';

it.each([
  { topics: undefined, triviaDeck: popCulture },
  { topics: ['world-events'] as const, triviaDeck: worldEvents },
  { topics: ['pop-culture', 'world-events'] as const, triviaDeck: [...popCulture, ...worldEvents] },
])('reveals answers and cycles through only the selected topics ($topics)', ({ topics, triviaDeck }) => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  const seen = new Set<string>();
  try {
    act(() => root.render(<Trivia topics={topics && [...topics]} />));
    for (let i = 0; i < triviaDeck.length; i++) {
      const card = triviaDeck.find(({ question }) => container.textContent?.includes(question))!;
      seen.add(card.question);
      advance(14_999);
      expect(container.querySelector('[role="timer"]')).toBeTruthy();
      expect(container.querySelector('strong')).toBeNull();
      advance(1);
      expect(container.querySelector('strong')?.textContent).toBe(card.answer);
      advance(8000);
      expect(container.textContent).not.toContain(card.question);
    }
    expect(seen.size).toBe(triviaDeck.length);
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
