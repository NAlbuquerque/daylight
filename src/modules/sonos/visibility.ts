import type { SonosState } from './types';

const idleDelay = 3 * 60_000;

export function sonosCardVisibility(state: SonosState, now: number, previousIdleSince?: number) {
  const idle = state.status === 'ready'
    && (state.transport === 'STOPPED' || state.transport === 'NO_MEDIA_PRESENT');
  const idleSince = idle ? previousIdleSince ?? now : undefined;
  return { idleSince, hideCard: idleSince !== undefined && now - idleSince >= idleDelay };
}
