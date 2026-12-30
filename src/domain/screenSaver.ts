import { isPresetId, maxBoardPresets, type BoardSettings } from '../modules/letter-board/message.ts';

export const notificationDurations = ['default', 2, 3, 5, 6, 8, 10, 15, 20, 30, 60] as const;
export function isNotificationDuration(value: unknown): value is (typeof notificationDurations)[number] {
  return notificationDurations.some((duration) => duration === value);
}

export const triviaTopics = ['pop-culture', 'world-events'] as const;
export type TriviaTopic = (typeof triviaTopics)[number];
export const defaultTriviaTopics: TriviaTopic[] = ['pop-culture'];

export const screenSaverDelays = [5, 10, 15, 30, 45, 60, 120, 240, 480] as const;
export const screenSaverStyles = ['letter-board', 'photos', 'clock', 'trivia'] as const;
export const maxScreenSaverPhotos = 100;
export const maxScreenSaverPhotoBytes = 1024 * 1024;
export const screenSaverEndpoint = '/api/screen-saver';
export const screenSaverPhotoSizesEndpoint = screenSaverEndpoint + '/photo-sizes';

export const boardRotationMinutes = [5, 10, 15, 30] as const;
export type BoardProtection = {
  pixelShift: boolean;
  rotate: boolean;
  intervalMinutes: (typeof boardRotationMinutes)[number];
  photoBreaks: boolean;
};
export const defaultBoardProtection: BoardProtection = {
  pixelShift: true, rotate: true, intervalMinutes: 5, photoBreaks: false,
};

export type ScreenSaverSettings = {
  enabled: boolean;
  delayMinutes: (typeof screenSaverDelays)[number];
  style: (typeof screenSaverStyles)[number];
  photoIds: string[];
  triviaTopics?: TriviaTopic[];
  protection?: BoardProtection;
  // Older layouts store "current", "random", or a single preset ID.
  boardSource?: string | BoardSelection;
  showNotifications?: boolean;
  notificationSeconds?: (typeof notificationDurations)[number];
  showClock?: boolean;
  shufflePhotos?: boolean;
};

export type BoardSelection = { presetIds: string[]; randomize: boolean };
type BoardSource = ScreenSaverSettings['boardSource'];

function validBoardSource(source: BoardSource) {
  if (typeof source !== 'object' || !source) {
    return source === undefined || source === 'current' || source === 'random' || isPresetId(source);
  }
  const { presetIds, randomize } = source;
  return typeof randomize === 'boolean' && Array.isArray(presetIds)
    && presetIds.length > 0 && presetIds.length <= maxBoardPresets
    && presetIds.every(isPresetId) && new Set(presetIds).size === presetIds.length;
}

export function boardSelection(board: BoardSettings, source: BoardSource): BoardSelection | undefined {
  if (typeof source === 'object') return source;
  if (source === 'random') return { presetIds: board.presets?.map(({ id }) => id) ?? [], randomize: true };
  if (isPresetId(source)) return { presetIds: [source], randomize: false };
}

// Keep the original source when every selected preset still exists.
export function availableBoardSource(board: BoardSettings, source: BoardSource): BoardSource {
  const selection = boardSelection(board, source);
  if (!selection) return source;
  const ids = new Set(board.presets?.map(({ id }) => id));
  const presetIds = selection.presetIds.filter((id) => ids.has(id));
  if (presetIds.length === selection.presetIds.length) return source;
  return presetIds.length ? { presetIds, randomize: selection.randomize } : 'current';
}

export function missingBoardPreset(board: BoardSettings, source: BoardSource) {
  return availableBoardSource(board, source) !== source;
}

export function pickBoardPreset(board: BoardSettings, source: BoardSource, random: number, previous?: string) {
  const selection = boardSelection(board, availableBoardSource(board, source));
  if (!selection?.presetIds.length) return;
  const { presetIds, randomize } = selection;
  const index = randomize ? Math.floor(random * presetIds.length)
    : (presetIds.indexOf(previous ?? '') + 1) % presetIds.length;
  return presetIds[index];
}

export const defaultScreenSaver: ScreenSaverSettings = {
  enabled: false, delayMinutes: 15, style: 'letter-board', photoIds: [],
};

export function isScreenSaverPhotoId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
}

export function isScreenSaverSettings(value: unknown): value is ScreenSaverSettings {
  if (!value || typeof value !== 'object') return false;
  const { enabled, delayMinutes, style, photoIds, triviaTopics: topics, boardSource, protection, showClock, shufflePhotos, showNotifications, notificationSeconds } = value as Partial<ScreenSaverSettings>;
  return typeof enabled === 'boolean' && delayMinutes !== undefined && screenSaverDelays.includes(delayMinutes)
    && (topics === undefined || (Array.isArray(topics) && topics.length > 0 && topics.length <= triviaTopics.length
      && topics.every((topic) => triviaTopics.includes(topic)) && new Set(topics).size === topics.length))
    && validBoardSource(boardSource)
    && (protection === undefined || (protection !== null && typeof protection === 'object'
      && typeof protection.pixelShift === 'boolean' && typeof protection.rotate === 'boolean'
      && typeof protection.photoBreaks === 'boolean' && boardRotationMinutes.includes(protection.intervalMinutes)))
    && (showNotifications === undefined || typeof showNotifications === 'boolean')
    && (notificationSeconds === undefined || isNotificationDuration(notificationSeconds))
    && (showClock === undefined || typeof showClock === 'boolean')
    && (shufflePhotos === undefined || typeof shufflePhotos === 'boolean')
    && style !== undefined && screenSaverStyles.includes(style)
    && Array.isArray(photoIds) && photoIds.length <= maxScreenSaverPhotos && photoIds.every(isScreenSaverPhotoId)
    && new Set(photoIds).size === photoIds.length && (!enabled || style !== 'photos' || photoIds.length > 0);
}

export function screenSaverPhotoUrl(id: string) {
  return screenSaverEndpoint + '/' + id;
}
