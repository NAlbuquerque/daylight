export const screenSaverDelays = [5, 10, 15, 30, 45, 60, 120, 240, 480] as const;
export const screenSaverStyles = ['letter-board', 'photos'] as const;
export const maxScreenSaverPhotos = 100;
export const maxScreenSaverPhotoBytes = 1024 * 1024;
export const screenSaverEndpoint = '/api/screen-saver';
export const screenSaverPhotoSizesEndpoint = screenSaverEndpoint + '/photo-sizes';

export type ScreenSaverSettings = {
  enabled: boolean;
  delayMinutes: (typeof screenSaverDelays)[number];
  style: (typeof screenSaverStyles)[number];
  photoIds: string[];
  showClock?: boolean;
  shufflePhotos?: boolean;
};

export const defaultScreenSaver: ScreenSaverSettings = {
  enabled: false, delayMinutes: 15, style: 'letter-board', photoIds: [],
};

export function isScreenSaverPhotoId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
}

export function isScreenSaverSettings(value: unknown): value is ScreenSaverSettings {
  if (!value || typeof value !== 'object') return false;
  const { enabled, delayMinutes, style, photoIds, showClock, shufflePhotos } = value as Partial<ScreenSaverSettings>;
  return typeof enabled === 'boolean' && delayMinutes !== undefined && screenSaverDelays.includes(delayMinutes)
    && (showClock === undefined || typeof showClock === 'boolean')
    && (shufflePhotos === undefined || typeof shufflePhotos === 'boolean')
    && style !== undefined && screenSaverStyles.includes(style)
    && Array.isArray(photoIds) && photoIds.length <= maxScreenSaverPhotos && photoIds.every(isScreenSaverPhotoId)
    && new Set(photoIds).size === photoIds.length && (!enabled || style !== 'photos' || photoIds.length > 0);
}

export function screenSaverPhotoUrl(id: string) {
  return screenSaverEndpoint + '/' + id;
}
