export const photosEndpoint = '/api/photos';
export const photoBytes = 3 * 1024 * 1024;

export const partyThemeIds = ['nye-2027'] as const;
export type PartyThemeId = typeof partyThemeIds[number];
export const defaultPartyTheme = partyThemeIds[0];

export function isPartyTheme(value: unknown): value is PartyThemeId {
  return partyThemeIds.some(id => id === value);
}

export interface PhotoLibrary {
  photos: string[];
  removed: string[];
  uploadKey: string;
  hasPartyAlbum?: boolean;
  party?: { theme: PartyThemeId; started: number; key: string; photos: PartyPhoto[] };
}

export const awards = ['Funniest', 'Best props', 'Best group'] as const;

export interface PartyPhoto {
  id: string;
  number: number;
  message: string;
  awards: string[];
}
