import { appearances, type Appearance } from '../domain/wallAppearance';

export const appearanceKey = 'home-calendar.appearance';

export function readAppearance(): Appearance {
  try {
    const saved = localStorage.getItem(appearanceKey);
    return appearances.find((appearance) => appearance === saved) ?? 'system';
  } catch {
    return 'system';
  }
}

export function applyAppearance(appearance: Appearance) {
  document.documentElement.dataset.appearance = appearance;
}

export function saveAppearance(appearance: Appearance) {
  applyAppearance(appearance);
  try {
    localStorage.setItem(appearanceKey, appearance);
  } catch {
    return;
  }
}
