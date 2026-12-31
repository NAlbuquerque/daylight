import { Temporal } from 'temporal-polyfill';
import type { PartyThemeId } from '../../domain/photos';

interface PartyTheme {
  label: string;
  description: string;
  heading: string;
  title: string;
  celebration?: string;
  countdownDate?: string;
  fireworks: boolean;
  challenges: readonly string[];
}

export const partyThemes: Record<PartyThemeId, PartyTheme> = {
  'nye-2027': {
    label: 'NYE 2027',
    description: 'Gold fireworks and a countdown to midnight on January 1, 2027.',
    heading: 'New Year’s Eve',
    title: '2027',
    celebration: 'Happy New Year',
    countdownDate: '2027-01-01',
    fireworks: true,
    challenges: [
      'Grab a prop and pose for your album cover.',
      'Find your color twin. Strike the same pose.',
      'Fit as many faces as you can into one selfie.',
      'Swap props with a friend. Keep a straight face.',
      'Show us your face when the clock strikes twelve.',
      'Recreate a photo from the beginning of the night.',
      'Make a human countdown with your fingers.',
      'Pose like you just won the lottery.',
      'Photobomb someone who’s in on the joke.',
      'Everybody freeze mid–dance move!',
    ],
  },
};

export function partyMidnight(theme: PartyTheme, timeZone: string) {
  if (!theme.countdownDate) return undefined;
  return Temporal.PlainDate.from(theme.countdownDate).toZonedDateTime(timeZone).epochMilliseconds;
}

export function partyClock(target: number, now: number) {
  const seconds = Math.ceil((target - now) / 1000);
  const phase = seconds > 60 ? 'party' : seconds > 0 ? 'countdown' : seconds > -30 ? 'toast' : 'after';
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return { phase, seconds, time: parts.map(n => String(Math.max(0, n)).padStart(2, '0')).join(':') };
}
