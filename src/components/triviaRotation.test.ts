import { expect, it, vi } from 'vitest';
import { popCulture, worldEvents } from './triviaDeck';
import { startRotation } from './triviaRotation';

it('shuffles unseen questions and retains history when a topic is disabled and restored', () => {
  const history = new Set([popCulture[0].question, worldEvents[0].question]);
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const single = startRotation(worldEvents, history);
    expect(single.order[0]).toBe(worldEvents[2]);
    const mixed = startRotation([...popCulture, ...worldEvents], single.seen);
    expect(mixed.order).toHaveLength(popCulture.length + worldEvents.length - 3);
    expect(mixed.order.every(({ question }) => !single.seen.has(question))).toBe(true);
  } finally {
    random.mockRestore();
  }
});
