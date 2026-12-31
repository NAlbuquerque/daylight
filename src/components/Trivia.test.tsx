// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { WallPageActivity } from '../lib/wallPageActivity';
import { Trivia, TriviaGame } from './Trivia';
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
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('keeps all questions distinct across both topics', () => {
  expect(popCulture).toHaveLength(264);
  for (const category of ['Movies', 'Music']) {
    expect(popCulture.filter((card) => card.category === category)).toHaveLength(66);
  }
  expect(worldEvents).toHaveLength(120);
  const cards = [...popCulture, ...worldEvents];
  expect(new Set(cards.map(({ question }) => question.toLowerCase())).size).toBe(cards.length);
});

it('resumes across dismissals without counting preview questions against the wall', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const play = (preview: boolean) => {
    act(() => root.render(<Trivia topics={['world-events']} preview={preview} />));
    const question = container.querySelector('.trivia-question')!.textContent;
    act(() => root.render(null));
    return question;
  };
  try {
    const questions = worldEvents.map(() => {
      play(true);
      return play(false);
    });
    expect(new Set(questions).size).toBe(worldEvents.length);
    expect(play(false)).not.toBe(questions.at(-1));
  } finally {
    act(() => root.unmount());
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});

it('offers three distinct options on every card', () => {
  for (const { question, answer, alternatives } of [...popCulture, ...worldEvents]) {
    expect(new Set([answer, ...alternatives]).size, question).toBe(3);
  }
});

it('shows Next question immediately after either answer, pauses and advances on timeout', () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const render = (active: boolean) => act(() => root.render(
    <WallPageActivity value={active}><TriviaGame /></WallPageActivity>,
  ));
  const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  const button = (label: string) => [...container.querySelectorAll('button')].find(item => item.textContent?.trim() === label)!;
  const current = () => worldEvents.find(card => card.question === container.querySelector('.trivia-question')?.textContent)!;
  try {
    render(true);
    expect(localStorage.getItem('daylight.trivia-game')).toBeNull();
    act(() => button('World events').click());
    for (const correct of [true, false]) {
      const card = current();
      const choices = [...container.querySelectorAll<HTMLButtonElement>('.trivia-choices button')];
      expect(choices).toHaveLength(3);
      expect(button('Next question')).toBeUndefined();
      advance(10_000);
      act(() => choices.find(choice => choice.textContent?.slice(1) === (correct ? card.answer : card.alternatives[0]))!.click());
      expect(container.querySelector('strong')?.textContent).toBe(correct ? 'Correct!' : 'Not quite!');
      expect(choices.every(choice => choice.disabled)).toBe(true);
      expect(container.querySelector('[data-correct="true"]')?.textContent).toBe(card.answer);
      expect(button('Next question').disabled).toBe(false);
      advance(6000);
      expect(container.textContent).toContain('Advances automatically in 2s');
      act(() => button('Next question').click());
      expect(current()).not.toBe(card);
    }
    const card = current();
    advance(5000);
    render(false);
    advance(30000);
    render(true);
    advance(9999);
    expect(container.querySelector('strong')).toBeNull();
    advance(1);
    expect(container.textContent).toContain('Time’s up!');
    advance(7999);
    expect(current()).toBe(card);
    advance(1);
    expect(current()).not.toBe(card);
    act(() => button('Topics').click());
    expect(button('Movies')).toBeTruthy();
    expect(localStorage.getItem('daylight.trivia')).toBeNull();
  } finally {
    act(() => root.unmount());
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
