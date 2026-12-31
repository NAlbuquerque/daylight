// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Sonos, SonosCard } from './Sonos';
import { SonosRooms } from './SonosRooms';
import { useSonos } from './useSonos';

it('can switch to a favorite playlist when the playback status is unavailable', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const play = vi.fn(async () => true);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    await act(async () => root.render(<Sonos state={{ status: 'unavailable' }} pending={false} error="" send={vi.fn()}
      favorites={{ list: { status: 'ready', items: [{ id: 'FV:2/1', title: 'Morning playlist', playable: true }] }, play, enqueue: vi.fn() }} />));
    const favorite = host.querySelector<HTMLButtonElement>('button[aria-label="Options for Morning playlist"]');
    expect(favorite?.getAttribute('aria-disabled')).toBe('false');
    await act(async () => favorite?.click());
    expect(play).not.toHaveBeenCalled();
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Play Morning playlist"]')!.click());
    expect(play).toHaveBeenCalledOnce();
    expect(play).toHaveBeenCalledWith('FV:2/1');
    expect(host.querySelector('button[aria-label="Starting Morning playlist"]')).not.toBeNull();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it.each(['compact', 'vinyl'] as const)('keeps the %s dashboard controls on their own playback state during regrouping', async (layout) => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const playing = { status: 'ready', rooms: ['Kitchen'], transport: 'PLAYING', title: 'First track', artist: 'Artist' };
  let finishLoading!: (response: Response) => void;
  const nextGroup = new Promise<Response>((resolve) => { finishLoading = resolve; });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const query = new URL(url, 'http://localhost').searchParams;
    if (query.has('groupRooms')) return Response.json({ target: 'office' });
    if (query.get('target') === 'office') return nextGroup;
    return Response.json(playing);
  }));

  function Wall() {
    const sonos = useSonos(true, true, false);
    return <>
      <SonosCard layout={layout} state={sonos.dashboard} controls={sonos} />
      <button id="apply" onClick={() => void sonos.roomControls.applyRooms('kitchen', ['kitchen', 'office'], ['office'])} />
      <output>{sonos.state?.status === 'ready' ? sonos.state.transport : 'loading'}</output>
    </>;
  }

  try {
    await act(async () => root.render(<Wall />));
    expect(host.querySelector('output')?.textContent).toBe('PLAYING');
    await act(async () => host.querySelector<HTMLButtonElement>('#apply')!.click());
    expect(host.querySelector('output')?.textContent).toBe('loading');
    expect(host.querySelector('.sonos-play-toggle')?.getAttribute('aria-label')).toBe('Pause');
    await act(async () => finishLoading(Response.json({ ...playing, rooms: ['Office'], transport: 'PAUSED_PLAYBACK' })));
    expect(host.querySelector('output')?.textContent).toBe('PAUSED_PLAYBACK');
    expect(host.querySelector('.sonos-play-toggle')?.getAttribute('aria-label')).toBe('Pause');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it.each(['compact', 'vinyl', 'full'] as const)('shows playback progress in the %s player', (layout) => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const controls = { pending: false, error: '', send: vi.fn() };
  const rooms = ['Kitchen', 'Living Room', 'Office'];
  const render = (transport: string, progress?: { elapsed: number; duration: number }) => {
    const state = { status: 'ready' as const, transport, rooms, title: 'Track', artist: 'Artist', progress };
    act(() => root.render(layout === 'full' ? <Sonos state={state} {...controls} />
      : <SonosCard layout={layout} state={state} controls={controls} />));
  };
  const offset = () => host.querySelector('.sonos-play-toggle .sonos-progress circle[stroke-dashoffset]')?.getAttribute('stroke-dashoffset');
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  try {
    render('PLAYING', { elapsed: 25, duration: 100 });
    expect(offset()).toBe('0.75');
    if (layout !== 'full') {
      expect(host.querySelector('.sonos-speaker-count')?.textContent).toBe('3');
      expect(host.querySelector('.sonos-room-names')?.textContent).toBe('Kitchen, Living Room, Office');
    }
    act(() => vi.advanceTimersByTime(5000));
    expect(offset()).toBe('0.7');
    render('PAUSED_PLAYBACK', { elapsed: 50, duration: 100 });
    act(() => vi.advanceTimersByTime(5000));
    expect(offset()).toBe('0.5');
    render('PLAYING');
    expect(host.querySelector('.sonos-progress')).toBeNull();
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('keeps the speaker tray open for playback controls and dismisses it when leaving the player', () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const roomControls = { setVolumesVisible: vi.fn(), selectRoom: vi.fn(), applyRooms: vi.fn() };
  const system = { rooms: [{ id: 'k', name: 'Kitchen' }], selected: 'k', groups: [{ id: 'k', members: ['k'] }] };
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    act(() => root.render(<>
      <SonosRooms current={system} roomControls={roomControls} pending={false} error="" send={vi.fn()} player={null}>
        <button>Play</button>
      </SonosRooms>
      <button>View queue</button>
    </>));
    const trigger = host.querySelector<HTMLButtonElement>('.sonos-speaker-pill')!;
    const close = host.querySelector<HTMLButtonElement>('[aria-label="Close speaker tray"]')!;
    const outside = host.lastElementChild as HTMLButtonElement;
    act(() => trigger.click());
    act(() => host.querySelector<HTMLButtonElement>('.sonos-player-controls button:last-child')!.focus());
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    act(() => close.click());
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    act(() => trigger.click());
    act(() => outside.focus());
    expect(document.activeElement).toBe(outside);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    act(() => trigger.click());
    act(() => { outside.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(roomControls.setVolumesVisible).toHaveBeenLastCalledWith(false);
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it('stages speaker checkboxes separately from volume and rejects stale group edits', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const send = vi.fn(async () => {});
  const roomControls = {
    setVolumesVisible: vi.fn(), selectRoom: vi.fn(), applyRooms: vi.fn(async () => false),
  };
  const rooms = [{ id: 'k', name: 'Kitchen', volume: 22 }, { id: 'o', name: 'Office', volume: 12 }];
  function render(members: string[]) {
    const system = { rooms, selected: 'k', groups: [{ id: 'k', members },
      ...(members.includes('o') ? [] : [{ id: 'o', members: ['o'] }])] };
    act(() => root.render(<Sonos state={{ status: 'ready', title: 'Track', artist: 'Artist', transport: 'PLAYING',
      rooms: ['Kitchen'], system }} send={send} pending={false} error="" roomControls={roomControls} />));
  }
  const button = (text: string) => Array.from(host.querySelectorAll('button')).find((button) => button.textContent === text)!;
  const box = (name: string) => host.querySelector<HTMLInputElement>(`input[type="checkbox"][aria-label="${name}"]`)!;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    render(['k']);
    act(() => host.querySelector<HTMLButtonElement>('.sonos-speaker-pill')!.click());
    expect(roomControls.setVolumesVisible).toHaveBeenCalledWith(true);
    expect(box('Kitchen').checked).toBe(true);
    expect(box('Office').checked).toBe(false);
    expect(button('Apply')).toBeUndefined();
    const volume = host.querySelector<HTMLInputElement>('input[aria-label="Office volume"]')!;
    await act(async () => {
      volume.value = '18';
      volume.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(send).toHaveBeenCalledWith({ room: 'o', volume: 18 });
    expect(button('Apply')).toBeUndefined();
    act(() => box('Office').click());
    expect(button('Apply').disabled).toBe(false);
    act(() => box('Office').click());
    expect(button('Apply')).toBeUndefined();
    act(() => box('Kitchen').click());
    expect(button('Apply').disabled).toBe(true);
    act(() => button('Cancel').click());
    expect(button('Apply')).toBeUndefined();
    expect(box('Kitchen').checked).toBe(true);
    act(() => button('All speakers').click());
    expect(box('Office').checked).toBe(true);
    expect(host.querySelector('select')?.disabled).toBe(true);
    await act(async () => {
      volume.value = '24';
      volume.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(send).toHaveBeenCalledWith({ room: 'o', volume: 24 });
    expect(roomControls.applyRooms).not.toHaveBeenCalled();
    await act(async () => button('Apply').click());
    expect(roomControls.applyRooms).toHaveBeenCalledWith('k', ['k'], ['k', 'o']);
    expect(box('Office').checked).toBe(true);
    render(['k', 'o']);
    expect(button('Apply').disabled).toBe(true);
    act(() => button('Reset edits').click());
    act(() => box('Office').click());
    roomControls.applyRooms.mockResolvedValue(true);
    await act(async () => button('Apply').click());
    expect(roomControls.applyRooms).toHaveBeenLastCalledWith('k', ['k', 'o'], ['k']);
    expect(button('Apply')).toBeUndefined();
    act(() => host.querySelector<HTMLButtonElement>('.sonos-speaker-pill')!.click());
    expect(roomControls.setVolumesVisible).toHaveBeenLastCalledWith(false);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('only loads and displays a sleeve in the full app and keeps it across album tracks', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const controls = { pending: false, error: '', send: vi.fn() };
  const state = { status: 'ready' as const, transport: 'PLAYING', rooms: ['Kitchen'], title: 'First', artist: 'Artist',
    trackKey: 'one', sleeveAvailable: true, artwork: '/speaker.jpg', playbackContext: { album: 'Album' } };
  const request = vi.fn(async () => Response.json({ front: '/front.jpg', back: '/back.jpg' }));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', request);
  try {
    for (const layout of ['compact', 'vinyl'] as const) {
      await act(async () => root.render(<SonosCard layout={layout} state={state} controls={controls} />));
      expect(host.querySelector('.sonos-sleeve')).toBeNull();
      expect(request).not.toHaveBeenCalled();
    }
    await act(async () => root.render(<Sonos state={state} {...controls} showSleeves={false} />));
    expect(host.querySelector('.sonos-sleeve')).toBeNull();
    expect(request).not.toHaveBeenCalled();
    await act(async () => root.render(<Sonos state={state} {...controls} />));
    expect(host.querySelector('.sonos-sleeve img')?.getAttribute('src')).toBe('/front.jpg');
    await act(async () => root.render(<Sonos state={{ ...state, title: 'Second', trackKey: 'two' }} {...controls} />));
    expect(request).toHaveBeenCalledOnce();
    await act(async () => root.render(<Sonos state={{ ...state, transport: 'STOPPED' }} {...controls} />));
    expect(host.querySelector('.sonos-sleeve')).toBeNull();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
