import { useEffect, useRef, useState } from 'react';
import { initialRetryMs, useInitialRetry } from '../../lib/useInitialRetry';
import type { SonosCommand, SonosFavorites, SonosState, SonosSystem } from './types';

export function useSonos(active: boolean, fullScreen = false, includeFavorites = fullScreen) {
  const [snapshots, setSnapshots] = useState<{
    dashboard?: SonosState;
    player?: { target?: string; state: SonosState; includesRoomVolumes: boolean };
  }>({});
  const [system, setSystem] = useState<SonosSystem>();
  const [selectedRoom, setSelectedRoom] = useState<string>();
  const [pending, setPending] = useState(false);
  const [changingTrack, setChangingTrack] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [list, setList] = useState<SonosFavorites>();
  const sending = useRef(false);
  const [roomVolumesVisible, setRoomVolumesVisible] = useState(false);

  const target = fullScreen ? selectedRoom : undefined;
  const stateQuery = fullScreen ? new URLSearchParams({ rooms: '', ...(target && { target }) }).toString() : '';
  // Carry the dashboard playback into the full player while its room details load.
  const snapshot = snapshots.player;
  const state = fullScreen && snapshot && snapshot.target === target ? snapshot.state
    : !target ? snapshots.dashboard : undefined;

  const shouldRetry = useInitialRetry();
  useEffect(() => {
    if (!active || pending) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    function observe(state: SonosState) {
      if (sending.current) return;
      setSnapshots((previous) => {
        const player = { target, state, includesRoomVolumes: roomVolumesVisible };
        if (state.status === 'disabled') return { dashboard: state, player };
        if (!fullScreen) return { dashboard: state, player: previous.player?.target ? previous.player : undefined };
        return { player, dashboard: target ? previous.dashboard : state };
      });
      if (state.status === 'ready' && state.system) setSystem(state.system);
      setChangingTrack(false);
    }
    async function poll() {
      let next: SonosState;
      try {
        const url = stateQuery ? `/api/sonos?${stateQuery}${roomVolumesVisible ? '' : '&volumes=0'}` : '/api/sonos';
        const response = await fetch(url, { signal: controller.signal });
        next = response.ok ? await response.json() as SonosState
          : response.status === 401 || response.status === 403 ? { status: 'disabled' }
          : { status: 'unavailable' };
      } catch {
        next = { status: 'unavailable' };
      }
      if (controller.signal.aborted) return;
      const retry = shouldRetry(next.status === 'unavailable');
      if (!retry) observe(next);
      timer = setTimeout(poll, retry ? initialRetryMs : 4_000);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, fullScreen, pending, refresh, roomVolumesVisible, stateQuery, target, shouldRetry]);

  const retryFavorites = useInitialRetry();
  useEffect(() => {
    if (!active || !includeFavorites) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      let next: SonosFavorites | undefined = { status: 'unavailable' };
      try {
        const response = await fetch('/api/sonos?favorites', { signal: controller.signal });
        if (response.ok) {
          const data = await response.json() as SonosFavorites | { status: 'disabled' };
          if (data.status === 'disabled') next = undefined;
          if (data.status === 'ready' && Array.isArray(data.items)) next = data;
        } else if (response.status === 401 || response.status === 403) next = undefined;
      } catch { /* A subsequent poll can recover. */ }
      if (controller.signal.aborted) return;
      const retry = retryFavorites(next?.status === 'unavailable');
      if (!retry) setList(next);
      timer = setTimeout(poll, retry ? initialRetryMs : next?.status === 'ready' ? 60_000 : 10_000);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, includeFavorites, retryFavorites]);

  async function run(query: URLSearchParams, failure: string, applied?: (response: Response) => Promise<void>) {
    if (sending.current) return false;
    sending.current = true;
    setPending(true);
    const action = query.get('action');
    if (action === 'Next' || action === 'Previous' || query.has('queueTrack') || query.has('favorite')) setChangingTrack(true);
    setError('');
    try {
      const commandTarget = (state?.status === 'ready' ? state.system?.selected : undefined)
        ?? target ?? (fullScreen ? system?.selected : undefined);
      if (commandTarget && !query.has('target')) query.set('target', commandTarget);
      const response = await fetch(`/api/sonos?${query}`, {
        method: 'POST', signal: query.has('favorite') || query.has('enqueueFavorite') ? AbortSignal.timeout(45_000) : undefined,
      });
      if (response.status !== (applied ? 200 : 204)) throw new Error('Command failed.');
      await applied?.(response);
      return true;
    } catch {
      setError(failure);
      setChangingTrack(false);
      return false;
    } finally {
      sending.current = false;
      setPending(false);
      setRefresh((value) => value + 1);
    }
  }

  async function send(command: SonosCommand) {
    const query = new URLSearchParams(typeof command === 'string'
      ? { action: command } : 'volume' in command ? { volume: String(command.volume) }
        : 'mute' in command ? { mute: command.mute ? '1' : '0' }
          : 'shuffle' in command ? { shuffle: command.shuffle ? '1' : '0' }
            : 'queueTrack' in command ? { queueTrack: String(command.queueTrack), queueKey: command.queueKey }
              : { seek: String(command.seek), trackKey: command.trackKey });
    if (typeof command === 'object' && 'volume' in command && command.room) query.set('room', command.room);
    await run(query, query.has('seek') ? 'Sonos could not confirm the new playback position. Try again.'
      : 'Sonos could not complete that command. Try again.');
  }

  function selectRoom(room: string) {
    setSelectedRoom(room || undefined);
    setError('');
  }

  async function applyRooms(group: string, expected: string[], rooms: string[]) {
    const query = new URLSearchParams({ groupRooms: '', target: group });
    for (const room of expected) query.append('expected', room);
    for (const room of rooms) query.append('room', room);
    return run(query, 'Sonos could not apply all room changes. Check the current group and try again.', async (response) => {
      const data = await response.json() as { target?: string };
      if (!data.target) throw new Error('Sonos did not confirm the current group.');
      setSelectedRoom(data.target);
    });
  }

  return {
    state, dashboard: snapshots.dashboard, pending, changingTrack, error, send,
    roomControls: {
      system, selectRoom, applyRooms, setVolumesVisible: setRoomVolumesVisible,
      volumesReady: fullScreen && snapshot?.target === target && !!snapshot?.includesRoomVolumes,
    },
    favorites: {
      list,
      enqueue: (id: string) => run(new URLSearchParams({ enqueueFavorite: id }), 'Sonos could not add that favorite to the queue.'),
      play: (id: string) => run(new URLSearchParams({ favorite: id }), 'Sonos could not play that favorite. Try again.'),
    },
  };
}
