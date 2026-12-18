import { meanings } from './words';

export type Word = keyof typeof meanings;
const words = Object.keys(meanings) as Word[];
const storageKey = 'daylight.word';

export function shuffle() {
  const deck = [...words];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// Only rotate the unplayed part so skips never bring back an earlier day's word.
export function skip(deck: Word[], index: number) {
  return [...deck.slice(0, index), ...deck.slice(index + 1), deck[index]];
}

export function readDeck(year: number, today: number) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    const deck: unknown = saved?.deck;
    if (saved?.year === year && Array.isArray(deck) && deck.length > today
      && deck.every(word => typeof word === 'string') && new Set(deck).size === deck.length) {
      const isCurrent = (word: string): word is Word => Object.hasOwn(meanings, word);
      if (deck.length === words.length && deck.every(isCurrent)) return deck;

      // Keep dates through today stable when a vocabulary update changes the pool.
      const history = deck.slice(0, today + 1);
      const kept = new Set(history.filter(isCurrent));
      const remaining = shuffle().filter(word => !kept.has(word));
      return [...history.map(word => isCurrent(word) ? word : remaining.pop()!), ...remaining];
    }
  } catch { /* Start fresh if browser storage is unavailable or damaged. */ }
  return shuffle();
}

export function saveDeck(year: number, deck: Word[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ year, deck }));
  } catch { /* The current session still works without storage. */ }
}
