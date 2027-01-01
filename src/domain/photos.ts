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
  removedRevision: string;
  uploadKey: string;
  albums?: PartyAlbumSummary[];
  shareOrigin?: string;
  party?: { wifiRevision?: number; theme: PartyThemeId; started: number; key: string; photos: PartyPhoto[] };
}

export const awards = [
  'Funniest', 'Best props', 'Best group', 'Most photogenic', 'Best pose',
  'Most likely to pass out on the couch', 'Most likely to slay it in 2028',
] as const;

export type BallotEntry = { number: number; id?: string };

export interface PartyAlbumSummary {
  id: number;
  theme: PartyThemeId;
  started: number;
  live: boolean;
  shareKey?: string;
  count: number;
  removedCount: number;
  deleteRevision?: string;
}

export interface PartyPhoto {
  id: string;
  number: number;
  message: string;
  awards: string[];
  votes?: Partial<Record<typeof awards[number], number>>;
}

export function partyPhotoName(photo: PartyPhoto) {
  return String(photo.number).padStart(3, '0') + '.jpg';
}

export function guestbookEntry(photo: PartyPhoto) {
  return [partyPhotoName(photo), ...photo.awards, photo.message].filter(Boolean).join(' · ');
}
