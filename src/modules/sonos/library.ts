import type { SonosFavorite } from './types.ts';

export type Library = {
  order: string[];
  pinned: string[];
  collections: { name: string; ids: string[] }[];
};

export type LibraryControls = {
  revision: number;
  saved?: Library;
  locked: boolean;
  error?: string;
  apply: (library: Library, done: () => void) => void;
};

function ids(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(id => typeof id === 'string' && id.length && id.length <= 512)
    && new Set(value).size === value.length;
}

export function isLibrary(value: unknown): value is Library {
  if (!value || typeof value !== 'object') return false;
  const { order, pinned, collections } = value as Partial<Library>;
  return ids(order) && ids(pinned) && Array.isArray(collections)
    && collections.every(group => group && typeof group.name === 'string' && group.name.trim()
      && group.name.length <= 40 && ids(group.ids))
    && new Set(collections.map(group => group.name.trim().toLowerCase())).size === collections.length;
}

export function orderedFavorites(items: SonosFavorite[], library?: Library) {
  if (!library) return items;
  const ranks = new Map(library.order.map((id, index) => [id, index]));
  const pinned = new Set(library.pinned);
  const rank = (id: string) => ranks.get(id) ?? ranks.size;
  return [...items].sort((a, b) => Number(pinned.has(b.id)) - Number(pinned.has(a.id)) || rank(a.id) - rank(b.id));
}
