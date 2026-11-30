import { expect, it } from 'vitest';
import { sonosCardVisibility } from './visibility';

it('hides after three continuous minutes stopped and resets on playback, pause, or connection loss', () => {
  const stopped = { status: 'ready' as const, rooms: [], title: 'Last track', artist: '', transport: 'STOPPED' };
  const start = sonosCardVisibility(stopped, 1_000);
  expect(start).toEqual({ idleSince: 1_000, hideCard: false });
  expect(sonosCardVisibility(stopped, 180_999, start.idleSince).hideCard).toBe(false);
  expect(sonosCardVisibility(stopped, 181_000, start.idleSince).hideCard).toBe(true);
  expect(sonosCardVisibility({ ...stopped, transport: 'NO_MEDIA_PRESENT' }, 181_000, start.idleSince).hideCard).toBe(true);
  for (const transport of ['PLAYING', 'PAUSED_PLAYBACK']) {
    expect(sonosCardVisibility({ ...stopped, transport }, 190_000, start.idleSince))
      .toEqual({ idleSince: undefined, hideCard: false });
  }
  expect(sonosCardVisibility({ status: 'unavailable' }, 190_000, start.idleSince))
    .toEqual({ idleSince: undefined, hideCard: false });
});
