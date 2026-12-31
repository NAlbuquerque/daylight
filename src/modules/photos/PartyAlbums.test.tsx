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
