import { textSizes, type TextSize } from '../domain/wallAppearance';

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
