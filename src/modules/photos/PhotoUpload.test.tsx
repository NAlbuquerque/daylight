// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { UploadPage } from './PhotoUpload';

vi.mock('../../lib/preparePhoto', () => ({
  acceptedPhotos: 'image/jpeg', preparePhoto: async (file: File) => file,
}));

it('opens the guest album and fetches its photos without newer Safari abort helpers', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('AbortSignal', class {});
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:guest-photo';
    static revokeObjectURL = vi.fn();
  });
  const requests = vi.fn(async (path: string) => {
    if (path === '/api/photos/destination') return Response.json({ theme: 'nye-2027', sharing: true });
    if (path === '/api/photos/shared') return Response.json({
      theme: 'nye-2027', live: true, photos: [{ number: 1, id: 'one', awards: [] }],
    });
    return new Response('photo');
  });
  vi.stubGlobal('fetch', requests);
  const original = location.href;
  const node = document.body.appendChild(document.createElement('div'));
  const root = createRoot(node);
  try {
    history.replaceState(null, '', '/?view=upload&party=1#party-example');
    await act(async () => root.render(<UploadPage />));
    expect(node.textContent).toContain('NYE 2027');
    await act(async () => Array.from(node.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Album')!.click());
    expect(node.querySelector('img[alt="Photo #1"]')?.getAttribute('src')).toBe('blob:guest-photo');
    expect(requests).toHaveBeenLastCalledWith('/api/photos/shared/one', expect.objectContaining({
      method: 'POST', headers: { 'X-Album-Key': 'party-example' },
    }));
  } finally {
    await act(async () => root.unmount());
    node.remove();
    history.replaceState(null, '', original);
    vi.unstubAllGlobals();
  }
});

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
    expect(node.querySelector('input[aria-label="Guestbook message"]')).toBeNull();
    expect(node.textContent).not.toContain('Watch live');
    expect(node.textContent).toContain('Vote for photos');
    expect(node.textContent).toContain('Upload photos');
    await select();
    expect(node.querySelector('.party-preview img')).toBeTruthy();
    expect(node.textContent).not.toContain('Vote for photos');
    const message = node.querySelector<HTMLInputElement>('[aria-label="Guestbook message"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(message, 'Happy New Year!');
      message.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(requests).toHaveBeenCalledTimes(2);
    expect(node.querySelector('.party-recent')).toBeNull();
    await act(async () => node.querySelector<HTMLButtonElement>('.photo-upload button')!.click());
    expect(requests).toHaveBeenLastCalledWith('/api/photos', expect.objectContaining({
      headers: expect.objectContaining({ 'X-Upload-Key': 'party-example', 'X-Message': 'Happy%20New%20Year!' }),
    }));
    expect(node.textContent).toContain('Shared 1 photo with NYE 2027');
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

it('lets guests vote by wall number, return and change their pick for a long award', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const requests = vi.fn(async (path: string) => {
    if (path === '/api/photos/ballot') return Response.json([{ number: 12 }, { number: 11 }]);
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
    await act(async () => button('Vote for photos').click());
    expect(node.querySelector('.photo-upload')).toBeNull();
    expect(node.querySelectorAll('.party-awards button')).toHaveLength(7);
    const category = 'Most likely to pass out on the couch';
    await act(async () => button(category).click());
    expect(node.querySelector('.party-ballot img')).toBeNull();
    expect(requests).toHaveBeenCalledTimes(2);
    await act(async () => button('#12').click());
    expect(requests).toHaveBeenLastCalledWith('/api/photos/vote', expect.objectContaining({
      headers: expect.objectContaining({ 'X-Entry': '12', 'X-Award': category, 'X-Upload-Key': 'party-example' }),
    }));
    expect(node.textContent).toContain('Vote saved for #12');
    await act(async () => button('Back').click());
    await act(async () => button('Vote for photos').click());
    const pick = node.querySelector<HTMLButtonElement>('.party-awards button:has(span)')!;
    expect(pick.textContent).toContain('#12');
    await act(async () => pick.click());
    expect(button('#12').getAttribute('aria-pressed')).toBe('true');
    await act(async () => button('#11').click());
    expect(node.querySelector('.party-awards span')?.textContent).toContain('#11');
  } finally {
    await act(async () => root.unmount());
    node.remove();
    localStorage.removeItem('daylight.voter');
    history.replaceState(null, '', original);
    vi.unstubAllGlobals();
  }
});

it('loads shared photos only after choosing an award and reuses them for the next vote', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:photo';
    static revokeObjectURL = revoke;
  });
  let sharing = true;
  const requests = vi.fn(async (path: string) => {
    if (path === '/api/photos/ballot') return Response.json([{ number: 8, id: 'eight' }]);
    if (path === '/api/photos/shared/eight') return new Response('photo');
    return Response.json({ theme: 'nye-2027', sharing });
  });
  vi.stubGlobal('fetch', requests);
  const node = document.body.appendChild(document.createElement('div'));
  const root = createRoot(node);
  const original = location.href;
  const click = (label: string) => act(async () => {
    Array.from(node.querySelectorAll('button')).find(b => b.textContent?.trim() === label)!.click();
  });
  try {
    history.replaceState(null, '', '/?view=upload#party-example');
    await act(async () => root.render(<UploadPage />));
    expect(node.textContent).toContain('Watch live');
    expect(node.textContent).toContain('Album');
    await click('Vote for photos');
    expect(requests).toHaveBeenCalledTimes(2);
    await click('Funniest');
    expect(node.querySelector('.party-ballot img')?.getAttribute('src')).toBe('blob:photo');
    await click('Awards');
    await click('Best pose');
    expect(requests).toHaveBeenCalledTimes(3);
    await click('Awards');
    sharing = false;
    await click('Back');
    expect(node.textContent).not.toContain('Watch live');
    expect(revoke).toHaveBeenCalledWith('blob:photo');
  } finally {
    await act(async () => root.unmount());
    node.remove();
    history.replaceState(null, '', original);
    vi.unstubAllGlobals();
  }
});
