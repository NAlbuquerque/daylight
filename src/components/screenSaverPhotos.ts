export function startingPhotos(library: readonly string[], shuffle: boolean, limit: number) {
  const order = [...new Set(library)];
  if (shuffle) {
    for (let index = order.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [order[index], order[other]] = [order[other], order[index]];
    }
  }
  return order.slice(0, limit);
}

export function rotatePhotos(library: readonly string[], visible: string[], index: number, random?: number) {
  if (visible.length === 0) return visible;
  const tile = index % visible.length;
  const first = library.indexOf(visible[tile]);
  const available = [...library.slice(first + 1), ...library.slice(0, first)]
    .filter((source) => !visible.includes(source));
  const next = [...visible];
  if (available.length) {
    next[tile] = available[Math.floor((random ?? 0) * available.length)];
  } else if (visible.length > 1) {
    const offset = 1 + Math.floor((random ?? 0) * (visible.length - 1));
    const other = (tile + offset) % visible.length;
    [next[tile], next[other]] = [next[other], next[tile]];
  }
  return next;
}

export function portraitTileCount(available: number, hasLandscape: boolean) {
  if (available < 2) return available;
  return Math.min(hasLandscape ? 4 : 6, available - available % 2);
}

export function photoRows(portraits: readonly string[], landscape?: string, landscapeRow = Math.floor(Math.ceil(portraits.length / 2) / 2)) {
  const rows = [];
  for (let index = 0; index < portraits.length; index += 2) {
    rows.push({ sources: portraits.slice(index, index + 2), landscape: false });
  }
  if (landscape) rows.splice(landscapeRow % (rows.length + 1), 0, { sources: [landscape], landscape: true });
  return rows;
}

export function portraitColumnShare(first: number, second: number) {
  return Math.max(0.4, Math.min(0.6, first / (first + second)));
}

export const photoCompositions = ['landscape-top', 'landscape-middle', 'landscape-bottom', 'current'] as const;

export const sixPhotoLayouts = {
  'landscape-top': {
    rows: 7,
    landscapeRow: 1,
    portraits: [['2 / 5', '1 / 8'], ['5 / 8', '1 / 8'], ['2 / 4', '8 / -1'], ['4 / 6', '8 / -1'], ['6 / 8', '8 / -1']],
  },
  'landscape-middle': {
    rows: 3,
    landscapeRow: 2,
    portraits: [['1', '1 / 7'], ['1', '7 / -1'], ['3', '1 / 5'], ['3', '5 / 9'], ['3', '9 / -1']],
  },
  'landscape-bottom': {
    rows: 7,
    landscapeRow: 7,
    portraits: [['1 / 3', '1 / 6'], ['3 / 5', '1 / 6'], ['5 / 7', '1 / 6'], ['1 / 4', '6 / -1'], ['4 / 7', '6 / -1']],
  },
} as const;

export function photoCompositionAt(step: number, canShowSix: boolean) {
  return canShowSix ? photoCompositions[Math.floor(step / 3) % photoCompositions.length] : 'current';
}

export function fitPhotoSelection(library: readonly string[], visible: string[], count: number, random = 0) {
  const retained = visible.filter((source) => library.includes(source)).slice(0, count);
  if (retained.length === count) return retained;
  const available = library.filter((source) => !retained.includes(source));
  const start = Math.floor(random * available.length);
  return [...retained, ...available.slice(start), ...available.slice(0, start)].slice(0, count);
}

export function replacePhotoSet(
  portraits: readonly string[],
  landscapes: readonly string[],
  previous: { secondary: string[]; landscape: string[] },
  count: number,
  random = 0,
) {
  const outgoing = new Set([...previous.secondary, ...previous.landscape]);
  const freshLandscapes = landscapes.filter((source) => !outgoing.has(source));
  const landscape = freshLandscapes.length
    ? [freshLandscapes[Math.floor(random * freshLandscapes.length)]]
    : rotatePhotos(landscapes, previous.landscape, 0, random);
  const candidates = [...portraits, ...landscapes].filter((source) => source !== landscape[0]);
  const fresh = candidates.filter((source) => !outgoing.has(source));
  const reused = candidates.filter((source) => outgoing.has(source));
  const index = Math.floor(random * fresh.length);
  const secondary = [...fresh.slice(index), ...fresh.slice(0, index), ...reused].slice(0, count);

  // With a small library, move any reused photo away from its previous slot.
  if (secondary.length > 1) {
    for (let slot = 0; slot < secondary.length; slot++) {
      if (secondary[slot] !== previous.secondary[slot]) continue;
      const next = (slot + 1) % secondary.length;
      [secondary[slot], secondary[next]] = [secondary[next], secondary[slot]];
    }
  }
  return { landscape, secondary };
}
