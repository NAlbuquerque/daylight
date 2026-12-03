import type { SonosState } from './types';

export function isSonosPlaying(state?: SonosState) {
  return state?.status === 'ready' && state.transport === 'PLAYING';
}
