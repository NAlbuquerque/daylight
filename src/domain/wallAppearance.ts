export const appearances = ['system', 'light', 'dark'] as const;
export type Appearance = (typeof appearances)[number];

export const textSizes = ['standard', 'large', 'extra-large', 'xx-large'] as const;
export type TextSize = (typeof textSizes)[number];

export const appTransitions = ['scale-fade', 'fade', 'instant'] as const;
export type AppTransition = (typeof appTransitions)[number];
export const defaultAppTransition: AppTransition = 'scale-fade';

export interface WallAppearance {
  theme?: Appearance;
  textSize?: TextSize;
  appTransition?: AppTransition;
}

export function isWallAppearance(value: unknown): value is WallAppearance {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { theme, textSize, appTransition } = value as Record<string, unknown>;
  return (theme === undefined || appearances.some((option) => option === theme))
    && (textSize === undefined || textSizes.some((option) => option === textSize))
    && (appTransition === undefined || appTransitions.some((option) => option === appTransition));
}
