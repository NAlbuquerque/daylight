// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { UploadPage } from './PhotoUpload';

vi.mock('../../lib/preparePhoto', () => ({
  acceptedPhotos: 'image/jpeg', preparePhoto: async (file: File) => file,
}));

it('rechecks a reused tab, drops previous selections and shares only after confirmation', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:photo';
    static revokeObjectURL = revoke;
  });
  const requests = vi.fn(async (path: string, init: RequestInit) => {
    const key = new Headers(init.headers).get('X-Upload-Key');
    if (path === '/api/photos/destination') {
      if (key === 'expired') return new Response(null, { status: 401 });
      return Response.json({ theme: key === 'regular' ? null : 'nye-2027' });
    }
    return new Response(null, { status: 201 });
  });
  vi.stubGlobal('fetch', requests);
  const node = document.body.appendChild(document.createElement('div'));
  const root = createRoot(node);
  const original = location.href;
  async function scan(key: string) {
    await act(async () => {
      history.replaceState(null, '', '/?view=upload#' + key);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
  }
  async function select() {
    const input = node.querySelector('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['jpeg'], 'photo.jpg')] });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  }
  try {
    await scan('regular');
    await act(async () => root.render(<UploadPage />));
    await select();
    expect(node.textContent).toContain('Add to regular Photos');
    await scan('party-example');
    expect(node.querySelector('h1')?.textContent).toBe('NYE 2027');
    expect(node.textContent).not.toContain('selected');
    await select();
    expect(requests).toHaveBeenCalledTimes(2);
    expect(node.querySelector('.party-recent')).toBeNull();
    await act(async () => node.querySelector<HTMLButtonElement>('.photo-upload button')!.click());
    expect(requests).toHaveBeenLastCalledWith('/api/photos', expect.objectContaining({
      headers: expect.objectContaining({ 'X-Upload-Key': 'party-example' }),
    }));
    expect(node.textContent).toContain('Added 1 of 1 to NYE 2027');
    expect(node.querySelector('.party-recent img')).toBeTruthy();
    await scan('expired');
    expect(revoke).toHaveBeenCalledWith('blob:photo');
    expect(node.textContent).toContain('expired');
    expect(node.querySelector('input[type=file]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    node.remove();
    history.replaceState(null, '', original);
    vi.unstubAllGlobals();
  }
});

it('shows shortcut guidance for a verified party and remembers dismissal without saving the link', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ theme: 'nye-2027' })));
  const original = location.href;
  const node = document.body.appendChild(document.createElement('div'));
  const root = createRoot(node);
  const key = 'daylight.hideShortcut.party';
  try {
    history.replaceState(null, '', '/?view=upload&party=1#party-example');
    await act(async () => root.render(<UploadPage />));
    expect(node.querySelector('.home-screen-prompt summary')?.textContent).toContain('Add to Home Screen');
    expect(node.querySelector('.home-screen-prompt')?.textContent).toContain('expires');
    await act(async () => node.querySelector<HTMLButtonElement>('[aria-label="Dismiss Home Screen suggestion"]')!.click());
    expect(node.querySelector('.home-screen-prompt')).toBeNull();
    expect(localStorage.getItem(key)).toBe('1');
  } finally {
    await act(async () => root.unmount());
    node.remove();
    localStorage.removeItem(key);
    history.replaceState(null, '', original);
    vi.unstubAllGlobals();
  }
});

it('lets a guest tap a voting number and a long award without typing', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const requests = vi.fn(async (path: string) => {
    if (path === '/api/photos/ballot') return Response.json([{ number: 12 }]);
    if (path === '/api/photos/vote') return new Response(null, { status: 204 });
    return Response.json({ theme: 'nye-2027' });
  });
  vi.stubGlobal('fetch', requests);
  const node = document.body.appendChild(document.createElement('div'));
  const root = createRoot(node);
  const original = location.href;
  const button = (label: string) => Array.from(node.querySelectorAll('button')).find(b => b.textContent?.trim() === label)!;
  try {
    history.replaceState(null, '', '/?view=upload#party-example');
    await act(async () => root.render(<UploadPage />));
    await act(async () => button('Vote in the photo awards').click());
    expect(node.querySelector('.party-ballot img')).toBeNull();
    await act(async () => button('#12').click());
    expect(node.querySelectorAll('.party-ballot > button')).toHaveLength(8);
    const category = 'Most likely to pass out on the couch';
    await act(async () => button(category).click());
    expect(requests).toHaveBeenLastCalledWith('/api/photos/vote', expect.objectContaining({
      headers: expect.objectContaining({ 'X-Entry': '12', 'X-Award': category, 'X-Upload-Key': 'party-example' }),
    }));
    expect(node.textContent).toContain('Vote saved for #12');
  } finally {
    await act(async () => root.unmount());
    node.remove();
    localStorage.removeItem('daylight.voter');
    history.replaceState(null, '', original);
    vi.unstubAllGlobals();
  }
});
