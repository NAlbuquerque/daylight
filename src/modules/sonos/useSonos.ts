import { useEffect, useRef, useState } from 'react';
import type { SonosCommand, SonosFavorites, SonosState, SonosSystem } from './types';

export function useSonos(active: boolean, fullScreen = false) {
  const [snapshot, setSnapshot] = useState<{ query: string; state: SonosState }>();
  const [system, setSystem] = useState<SonosSystem>();
  const [selectedRoom, setSelectedRoom] = useState<string>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [list, setList] = useState<SonosFavorites>();
  const sending = useRef(false);
  const speakers = useRef<HTMLDivElement>(null);
  const [roomVolumesVisible, setRoomVolumesVisible] = useState(false);

  useEffect(() => {
    const target = speakers.current;
    if (!active || !fullScreen || !target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setRoomVolumesVisible(entry.isIntersecting));
    observer.observe(target);
    return () => observer.disconnect();
  }, [active, fullScreen]);
  const target = fullScreen ? selectedRoom : undefined;
  const stateQuery = fullScreen ? new URLSearchParams({ rooms: '', ...(target && { target }) }).toString() : '';
  const state = snapshot?.query === stateQuery ? snapshot.state : undefined;

  useEffect(() => {
    if (!active || pending) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    function observe(state: SonosState) {
      if (controller.signal.aborted) return;
      setSnapshot({ query: stateQuery, state });
      if (state.status === 'ready' && state.system) setSystem(state.system);
    }
    async function poll() {
      try {
        const volumes = roomVolumesVisible || typeof IntersectionObserver === 'undefined';
        const url = stateQuery ? `/api/sonos?${stateQuery}${volumes ? '' : '&volumes=0'}` : '/api/sonos';
        const response = await fetch(url, { signal: controller.signal });
        const next = response.ok ? await response.json() as SonosState : { status: 'unavailable' } as const;
        observe(next);
      } catch {
        observe({ status: 'unavailable' });
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 4_000);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, pending, refresh, roomVolumesVisible, stateQuery]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      let next: SonosFavorites = { status: 'unavailable' };
      try {
        const response = await fetch('/api/sonos?favorites', { signal: controller.signal });
        if (response.ok) {
          const data = await response.json() as SonosFavorites;
          if (data.status === 'ready' && Array.isArray(data.items)) next = data;
        }
      } catch { /* A subsequent poll can recover. */ }
      if (controller.signal.aborted) return;
      setList(next);
      timer = setTimeout(poll, next.status === 'ready' ? 60_000 : 10_000);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active]);

  async function run(query: URLSearchParams, failure: string, applied?: (response: Response) => Promise<void>) {
    if (sending.current) return false;
    sending.current = true;
    setPending(true);
    setError('');
    try {
      const commandTarget = (state?.status === 'ready' ? state.system?.selected : undefined)
        ?? target ?? (fullScreen ? system?.selected : undefined);
      if (commandTarget && !query.has('target')) query.set('target', commandTarget);
      const response = await fetch(`/api/sonos?${query}`, {
        method: 'POST', signal: query.has('favorite') ? AbortSignal.timeout(45_000) : undefined,
      });
      if (response.status !== (applied ? 200 : 204)) throw new Error('Command failed.');
      await applied?.(response);
      return true;
    } catch {
      setError(failure);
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

  return { state, pending, error, send, speakers, roomControls: { system, selectRoom, applyRooms }, favorites: { list, play: (id: string) => run(
    new URLSearchParams({ favorite: id }), 'Sonos could not play that favorite. Try again.',
  ) } };
}
