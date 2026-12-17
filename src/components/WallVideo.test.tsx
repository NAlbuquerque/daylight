// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useWallIdle } from '../lib/useWallIdle';
import { WallVideo } from './WallVideo';

function Wall() {
  const { active, dismiss } = useWallIdle(1000);
  return <>
    {active && <div data-screen-saver />}
    <WallVideo blocked={false} onOpen={dismiss} />
  </>;
}

it('dismisses the screen saver for a video and starts a new idle delay when it closes', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Reflect.set(HTMLDialogElement.prototype, 'showModal', function (this: HTMLDialogElement) { this.open = true; });
  Reflect.set(HTMLDialogElement.prototype, 'close', function (this: HTMLDialogElement) { this.open = false; });
  class Receiver extends EventTarget {
    onmessage?: (event: MessageEvent<string>) => void;
    close() {}
  }
  const receiver = new Receiver();
  vi.stubGlobal('EventSource', class { constructor() { return receiver; } });
  const publish = vi.fn<typeof fetch>(async () => Response.json({ accepted: true }));
  vi.stubGlobal('fetch', publish);
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const open = (playbackId: string) => receiver.onmessage?.(new MessageEvent('message', {
    data: JSON.stringify({ id: 'M7lc1UVf-VE', playbackId }),
  }));
  const remoteClose = (playbackId: string) => receiver.dispatchEvent(new MessageEvent('command', {
    data: JSON.stringify({ playbackId, command: { action: 'close' } }),
  }));

  try {
    await act(async () => root.render(<Wall />));
    await act(async () => receiver.dispatchEvent(new MessageEvent('receiver', { data: '"wall"' })));
    await act(async () => vi.advanceTimersByTime(1000));
    expect(container.querySelector('[data-screen-saver]')).not.toBeNull();

    await act(async () => open('first-video'));
    expect(container.querySelector('dialog')?.open).toBe(true);
    expect(container.querySelector('[data-screen-saver]')).toBeNull();
    await act(async () => vi.advanceTimersByTime(3000));
    expect(container.querySelector('[data-screen-saver]')).toBeNull();

    await act(async () => remoteClose('old-video'));
    expect(container.querySelector('dialog')?.open).toBe(true);
    await act(async () => remoteClose('first-video'));
    expect(container.querySelector('dialog')).toBeNull();
    expect(JSON.parse(String(publish.mock.lastCall?.[1]?.body))).toMatchObject({ playbackId: 'first-video', player: null });
    await act(async () => vi.advanceTimersByTime(999));
    expect(container.querySelector('[data-screen-saver]')).toBeNull();
    await act(async () => vi.advanceTimersByTime(1));
    expect(container.querySelector('[data-screen-saver]')).not.toBeNull();

    await act(async () => open('next-video'));
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Close video"]')?.click());
    expect(container.querySelector('dialog')).toBeNull();
    expect(JSON.parse(String(publish.mock.lastCall?.[1]?.body))).toMatchObject({ playbackId: 'next-video', player: null });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
