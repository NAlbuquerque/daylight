// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { PartyAlbums } from './PartyAlbums';

it('defaults to keeping photos and clears the PIN after a rejected deletion', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const request = vi.fn(async () => new Response(null, { status: 401 }));
  vi.stubGlobal('fetch', request);
  const node = document.body.appendChild(document.createElement('div'));
  const root = createRoot(node);
  const button = (label: string) => Array.from(node.querySelectorAll('button')).find(b => b.textContent === label)!;
  try {
    await act(async () => root.render(<PartyAlbums refresh={vi.fn()} albums={[{
      id: 7, theme: 'nye-2027', started: 1, live: false, count: 0, removedCount: 2, deleteRevision: 'current',
    }]} />));
    const details = node.querySelector('details')!;
    await act(async () => {
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
    });
    const dialog = node.querySelector('dialog')!;
    dialog.showModal = () => { dialog.open = true; };
    await act(async () => button('Delete album').click());
    expect(button('Delete album only').disabled).toBe(true);
    const select = dialog.querySelector('select')!;
    expect(select.value).toBe('keep');
    const input = dialog.querySelector('input')!;
    await act(async () => {
      select.value = 'delete';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '123456');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(dialog.textContent).toContain('including 2 in Removed');
    await act(async () => button('Delete album and photos').click());
    expect(request).toHaveBeenCalledWith('/api/photos/albums/7', expect.objectContaining({
      method: 'DELETE', headers: { 'X-Album-Photos': 'delete', 'X-Album-Revision': 'current', 'X-Edit-Pin': '123456' },
    }));
    expect(input.value).toBe('');
    expect(dialog.querySelector('[role=alert]')?.textContent).toContain('edit PIN');
    expect(button('Delete album and photos').disabled).toBe(true);
  } finally {
    await act(async () => root.unmount());
    node.remove();
    vi.unstubAllGlobals();
  }
});

it('keeps export private to the console and cancels page reads on close', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const album = { id: 5, theme: 'nye-2027' as const, started: 1, live: false, count: 5, removedCount: 0 };
  const photos = [1, 2, 3, 4, 6].map(number => ({ id: 'id-' + number, number, message: '', awards: [] }));
  const endpoint = '/api/photos/albums/5';
  const request = vi.fn(async (url: string, init: RequestInit) => {
    if (url === endpoint) return Response.json(photos);
    return new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => reject(new Error())));
  });
  vi.stubGlobal('fetch', request);
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load: async () => [] } });
  const node = document.body.appendChild(document.createElement('div'));
  const root = createRoot(node);
  const button = () => Array.from(node.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Contact sheets');
  try {
    await act(async () => root.render(<PartyAlbums albums={[album]} />));
    const details = node.querySelector('details')!;
    await act(async () => {
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
    });
    expect(button()).toBeUndefined();
    await act(async () => root.render(<PartyAlbums albums={[album]} refresh={vi.fn()} />));
    HTMLDialogElement.prototype.showModal = vi.fn();
    await act(async () => button()!.click());
    const dialog = node.querySelector('dialog.contact-sheets')!;
    expect(dialog.textContent).toContain('Page 1 of 2');
    expect(request).toHaveBeenLastCalledWith(endpoint + '/id-1', expect.anything());
    const first = request.mock.calls.at(-1)![1].signal!;
    await act(async () => dialog.querySelector<HTMLButtonElement>('[aria-label="Next sheet"]')!.click());
    expect(first.aborted).toBe(true);
    expect(request).toHaveBeenLastCalledWith(endpoint + '/id-6', expect.anything());
    const last = request.mock.calls.at(-1)![1].signal!;
    await act(async () => dialog.dispatchEvent(new Event('close')));
    expect(last.aborted).toBe(true);
    expect(node.querySelector('dialog.contact-sheets')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    node.remove();
    Reflect.deleteProperty(document, 'fonts');
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    vi.unstubAllGlobals();
  }
});
