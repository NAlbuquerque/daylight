import { expect, it } from 'vitest';
import { isSonosPlaying } from './visibility';

const track = { status: 'ready' as const, rooms: ['Kitchen'], title: 'Track', artist: '' };

it.each(['STOPPED', 'NO_MEDIA_PRESENT', 'PAUSED_PLAYBACK', 'TRANSITIONING'])('does not report active playback during %s', (transport) => {
  expect(isSonosPlaying({ ...track, transport })).toBe(false);
});

it('recognizes playback even when track metadata is missing', () => {
  expect(isSonosPlaying({ ...track, transport: 'PLAYING', title: '' })).toBe(true);
});

it('reports no active playback while connecting or when Sonos is unavailable', () => {
  expect(isSonosPlaying()).toBe(false);
  expect(isSonosPlaying({ status: 'disabled' })).toBe(false);
  expect(isSonosPlaying({ status: 'unavailable' })).toBe(false);
});
