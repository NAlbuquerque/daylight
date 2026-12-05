export const appearances = ['system', 'light', 'dark'] as const;
export type Appearance = (typeof appearances)[number];

export const textSizes = ['standard', 'large', 'extra-large'] as const;
export type TextSize = (typeof textSizes)[number];

export interface WallAppearance {
  theme?: Appearance;
  textSize?: TextSize;
}

export function isWallAppearance(value: unknown): value is WallAppearance {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { theme, textSize } = value as Record<string, unknown>;
  return (theme === undefined || appearances.some((option) => option === theme))
    && (textSize === undefined || textSizes.some((option) => option === textSize));
}
