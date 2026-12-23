// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { GamesLauncher } from './GamesLauncher';

it('checks the drive on tray open and blocks confirmation if it was removed', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const admin = { configured: true, unlocked: false, authorize: vi.fn(), requestUnlock: vi.fn(), error: '', lock: vi.fn() };
  const fetcher = vi.fn(async () => Response.json({ gamingDrive: 'missing', rebootEnabled: true }));
  vi.stubGlobal('fetch', fetcher);
  const render = (active: boolean) => act(async () => root.render(<GamesLauncher admin={admin} active={active} />));
  const original = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  try {
    await render(false);
    expect(fetcher).not.toHaveBeenCalled();
    await render(true);
    expect(container.querySelector('button')).toBeNull();
    await render(false);
    fetcher.mockResolvedValueOnce(Response.json({ gamingDrive: 'ready' }));
    await render(true);
    expect(container.textContent).toBe('Games');
    await act(async () => { container.querySelector('button')!.click(); });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    const dialog = document.querySelector('dialog[open]')!;
    expect(dialog.textContent).toContain('No Batocera');
    const button = [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Launch Games')!;
    expect(button.disabled).toBe(true);
    button.click();
    expect(admin.authorize).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    HTMLDialogElement.prototype.showModal = original;
    vi.unstubAllGlobals();
  }
});

it('opens the saved PS5 shortcut without a Batocera drive or reboot', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const admin = { configured: true, unlocked: true, authorize: (run: () => void) => run(), requestUnlock: vi.fn(), error: '', lock: vi.fn() };
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => Response.json(url === '/api/system'
    ? { gamingDrive: 'missing', remotePlay: 'ready', rebootEnabled: true }
    : { nickname: 'PS5', host: '192.168.1.2', revision: 1, state: options?.method ? 'pending' : 'ready' }));
  vi.stubGlobal('fetch', fetcher);
  const original = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  try {
    await act(async () => root.render(<GamesLauncher admin={admin} active />));
    await act(async () => container.querySelector('button')!.click());
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    const dialog = document.querySelector('dialog[open]')!;
    expect(dialog.textContent).not.toContain('Batocera');
    const click = (label: string) => act(async () => {
      [...dialog.querySelectorAll('button')].find(button => button.textContent === label)!.click();
    });
    await click('PS5 Remote Play');
    expect(dialog.querySelector('input')?.value).toBe('PS5');
    await click('Play PS5');
    expect(fetcher).toHaveBeenLastCalledWith('/api/remote-play', expect.objectContaining({
      method: 'POST', body: expect.stringContaining('"action":"play"'),
    }));
  } finally {
    act(() => root.unmount());
    HTMLDialogElement.prototype.showModal = original;
    vi.unstubAllGlobals();
  }
});
