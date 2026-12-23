import { accents, appearances, defaultAccent, type Accent, type Appearance } from '../domain/wallAppearance';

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

export const accentKey = 'home-calendar.accent';

export function readAccent(): Accent {
  try {
    const saved = localStorage.getItem(accentKey);
    return accents.find((accent) => accent === saved) ?? defaultAccent;
  } catch {
    return defaultAccent;
  }
}

export function applyAccent(accent: Accent = defaultAccent) {
  document.documentElement.dataset.accent = accent;
}

export function saveAccent(accent: Accent) {
  applyAccent(accent);
  try {
    localStorage.setItem(accentKey, accent);
  } catch {
    return;
  }
}
