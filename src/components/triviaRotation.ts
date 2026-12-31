import type { Card } from './triviaDeck';

export function readHistory(key: string) {
  try {
    const history: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(history) && history.every((item) => typeof item === 'string')) {
      return new Set<string>(history);
    }
  } catch { /* Storage may be disabled or corrupt. */ }
  return new Set<string>();
}

export function saveHistory(key: string, seen: Set<string>) {
  try { localStorage.setItem(key, JSON.stringify([...seen])); } catch { /* Keep playing in memory. */ }
}

export function shuffle<T>(order: T[]) {
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// Shuffle only unseen questions, keeping progress for topics that are temporarily off.
export function startRotation(deck: Card[], history: Set<string>) {
  const seen = new Set(history);
  let order = deck.filter(({ question }) => !seen.has(question));
  if (!order.length) {
    order = [...deck];
    for (const { question } of deck) seen.delete(question);
  }
  shuffle(order);
  const previous = [...history].at(-1);
  if (order.length > 1 && order[0].question === previous) {
    [order[0], order[1]] = [order[1], order[0]];
  }
  seen.add(order[0].question);
  return { order, index: 0, seen };
}

export function advanceRotation(deck: Card[], current: ReturnType<typeof startRotation>) {
  const { order, seen } = current;
  const index = current.index + 1;
  if (index === order.length) return startRotation(deck, seen);
  return { order, index, seen: new Set(seen).add(order[index].question) };
}
