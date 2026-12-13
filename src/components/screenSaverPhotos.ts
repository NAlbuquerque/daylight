export function photoOrder(library: readonly string[], shuffle: boolean) {
  const order = [...new Set(library)];
  if (shuffle) {
    for (let index = order.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [order[index], order[other]] = [order[other], order[index]];
    }
  }
  return order;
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

type PhotoSelection = {
  widePhoto?: string;
  secondary: string[];
};

type PhotoRotation = PhotoSelection & {
  order: readonly string[];
  remaining: readonly string[];
};

function remainingPhotos(rotation: PhotoRotation) {
  const visible = new Set([rotation.widePhoto, ...rotation.secondary]);
  const available = rotation.remaining.filter((source) => !visible.has(source));
  if (available.length) return { remaining: rotation.remaining, available };

  // Keep visible photos in the next pass so they can return after leaving the grid.
  const { order } = rotation;
  return { remaining: order, available: order.filter((source) => !visible.has(source)) };
}

function showPhotos(rotation: PhotoRotation, selection: PhotoSelection, remaining: readonly string[]): PhotoRotation {
  const previous = new Set([rotation.widePhoto, ...rotation.secondary]);
  const introduced = new Set([selection.widePhoto, ...selection.secondary].filter((source) => !previous.has(source)));
  return { ...rotation, ...selection, remaining: remaining.filter((source) => !introduced.has(source)) };
}

export function replacePhotoSet(rotation: PhotoRotation, landscapes: ReadonlySet<string>, count: number) {
  const { remaining, available } = remainingPhotos(rotation);
  // Reserve the full-width tile from the upcoming batch when possible.
  const widePhoto = available.slice(0, count + 1).find((source) => landscapes.has(source))
    ?? rotation.widePhoto ?? available.find((source) => landscapes.has(source));
  // An expanding grid can exhaust the pass before filling every tile.
  const outgoingWide = rotation.widePhoto ? [rotation.widePhoto] : [];
  const candidates = new Set([...available, ...rotation.secondary, ...outgoingWide, ...rotation.order]);
  if (widePhoto) candidates.delete(widePhoto);
  const secondary = [...candidates].slice(0, count);

  // Move reused photos to new slots when the library is smaller than the grid.
  if (secondary.length > 1) {
    for (let slot = 0; slot < secondary.length; slot++) {
      if (secondary[slot] !== rotation.secondary[slot]) continue;
      const next = (slot + 1) % secondary.length;
      [secondary[slot], secondary[next]] = [secondary[next], secondary[slot]];
    }
  }
  return showPhotos(rotation, { widePhoto, secondary }, remaining);
}

export function rotatePhotos(rotation: PhotoRotation, landscapes: ReadonlySet<string>, index: number, changeWide: boolean) {
  const { remaining, available } = remainingPhotos(rotation);
  const [next] = available;
  if (changeWide && next && landscapes.has(next)) {
    return showPhotos(rotation, { widePhoto: next, secondary: rotation.secondary }, remaining);
  }

  const secondary = [...rotation.secondary];
  if (!secondary.length) return rotation;
  const tile = index % secondary.length;
  if (next) {
    secondary[tile] = next;
  } else if (secondary.length > 1) {
    const other = (tile + 1) % secondary.length;
    [secondary[tile], secondary[other]] = [secondary[other], secondary[tile]];
  }
  return showPhotos(rotation, { widePhoto: rotation.widePhoto, secondary }, remaining);
}
