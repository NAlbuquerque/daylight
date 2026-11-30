export const textSizes = ['standard', 'large', 'extra-large'] as const;
export type TextSize = (typeof textSizes)[number];
export const textSizeKey = 'daylight.text-size';

export function readTextSize(): TextSize {
  try {
    const saved = localStorage.getItem(textSizeKey);
    return textSizes.find((size) => size === saved) ?? 'standard';
  } catch {
    return 'standard';
  }
}

export function applyTextSize(size: TextSize) {
  document.documentElement.dataset.textSize = size;
}

export function saveTextSize(size: TextSize) {
  applyTextSize(size);
  try { localStorage.setItem(textSizeKey, size); } catch { /* The current view still updates. */ }
}
