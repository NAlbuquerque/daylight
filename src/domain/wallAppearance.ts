export const appearances = ['system', 'light', 'dark'] as const;
export type Appearance = (typeof appearances)[number];

export const accents = ['blue', 'sage', 'apricot', 'lilac', 'rose', 'aqua', 'warm-gray', 'cool-gray'] as const;
export type Accent = (typeof accents)[number];
export const defaultAccent: Accent = 'blue';

export const textSizes = ['standard', 'large', 'extra-large', 'xx-large'] as const;
export type TextSize = (typeof textSizes)[number];

export const appTransitions = ['scale-fade', 'fade', 'instant'] as const;
export type AppTransition = (typeof appTransitions)[number];
export const defaultAppTransition: AppTransition = 'scale-fade';

export const appClockPositions = ['off', 'top', 'bottom'] as const;
export type AppClockPosition = (typeof appClockPositions)[number];

export interface WallAppearance {
  theme?: Appearance;
  accent?: Accent;
  textSize?: TextSize;
  appClock?: AppClockPosition;
  appTransition?: AppTransition;
}

export function isWallAppearance(value: unknown): value is WallAppearance {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { theme, accent, textSize, appClock, appTransition } = value as Record<string, unknown>;
  return (theme === undefined || appearances.some((option) => option === theme))
    && (accent === undefined || accents.some((option) => option === accent))
    && (textSize === undefined || textSizes.some((option) => option === textSize))
    && (appClock === undefined || appClockPositions.some((option) => option === appClock))
    && (appTransition === undefined || appTransitions.some((option) => option === appTransition));
}
