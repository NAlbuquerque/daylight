export const defaultArrangeHoldMs = 650;

export function readArrangeHoldMs(value: unknown): number {
  const milliseconds = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof milliseconds === 'number' && Number.isSafeInteger(milliseconds)
    && milliseconds > 0 && milliseconds <= 2_147_483_647
    ? milliseconds : defaultArrangeHoldMs;
}

export type MusicOverride = 'default' | 'on' | 'off';
export type MusicProvider = 'gemini' | 'musicBrainz';
export type MusicSettings = {
  revision: number;
  overrides: Record<MusicProvider, MusicOverride>;
  defaults: Record<MusicProvider, boolean>;
  available: Record<MusicProvider, boolean>;
};

export function musicEnabled(settings: MusicSettings, provider: MusicProvider) {
  const choice = settings.overrides[provider];
  return settings.available[provider] && (choice === 'default' ? settings.defaults[provider] : choice === 'on');
}
