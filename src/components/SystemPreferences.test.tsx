// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { defaultConfiguration } from '../domain/dashboard';
import { SystemPreferences } from './SystemPreferences';

it.each([
  ['Top', 'appClock', 'top'],
  ['Bottom', 'appClock', 'bottom'],
  ['Sage', 'accent', 'sage'],
  ['Warm Gray', 'accent', 'warm-gray'],
  ['Cool Gray', 'accent', 'cool-gray'],
  ['Large', 'textSize', 'extra-large'],
  ['Extra Large', 'textSize', 'xx-large'],
])('saves %s with the latest revision and restores the Pi choices on conflict', async (label, key, value) => {
  const preferences = defaultConfiguration.regionalPreferences;
  const initial = { revision: 1, preferences, wallAppearance: { theme: 'light' } };
  const saved = { revision: 2, preferences, wallAppearance: { theme: 'dark' } };
  const latest = { revision: 3, preferences, wallAppearance: { theme: 'light', accent: 'rose', textSize: 'large' } };
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(initial))
    .mockResolvedValueOnce(Response.json(saved))
    .mockResolvedValueOnce(Response.json({ latest, error: 'Settings changed.' }, { status: 409 }));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', request);
  const authorize = vi.fn<(action: () => void) => void>();
  const container = document.createElement('div');
  const root = createRoot(container);
  const choice = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
    ?? Array.from(container.querySelectorAll('button')).find(button => button.textContent === label)!;
  try {
    await act(async () => {
      root.render(<SystemPreferences section="appearance" admin={{ configured: true, unlocked: false, requestUnlock: vi.fn(),
        authorize, lock: vi.fn(), error: '' }} />);
    });
    expect(container.textContent).not.toContain('Save settings');
    expect(choice('Blue').getAttribute('aria-pressed')).toBe('true');
    act(() => choice('Dark').click());
    expect(request).toHaveBeenCalledTimes(1);
    expect(choice('Light').getAttribute('aria-pressed')).toBe('true');
    await act(async () => authorize.mock.calls[0][0]());
    expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({ revision: 1, wallAppearance: saved.wallAppearance });
    expect(choice('Dark').getAttribute('aria-pressed')).toBe('true');
    authorize.mockImplementation((action) => action());
    await act(async () => choice(label).click());
    expect(JSON.parse(String(request.mock.calls[2][1]?.body))).toEqual({
      revision: 2, wallAppearance: { theme: 'dark', [key]: value },
    });
    expect(choice('Light').getAttribute('aria-pressed')).toBe('true');
    expect(choice('Rose').getAttribute('aria-pressed')).toBe('true');
    expect(choice('Medium').getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('Settings changed.');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('loads the existing notification duration and saves just the new duration', async () => {
  const initial = { revision: 4, preferences: defaultConfiguration.regionalPreferences, notificationSeconds: 8 };
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(initial))
    .mockResolvedValueOnce(Response.json({ ...initial, revision: 5, notificationSeconds: 'default' }));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', request);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SystemPreferences section="notifications" admin={{ configured: true, unlocked: true,
      authorize: (action) => action(), requestUnlock: vi.fn(), lock: vi.fn(), error: '' }} />));
    const select = container.querySelector('select')!;
    expect(select.value).toBe('8');
    act(() => {
      select.value = 'default';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => container.querySelector('button')!.click());
    expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({ revision: 4, notificationSeconds: 'default' });
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it('previews wallpaper locally, discards changes and applies a single photo with the existing theme', async () => {
  const photoId = '31ca4728-87ad-42be-865a-7970566f3720';
  const preferences = defaultConfiguration.regionalPreferences;
  const wallpaper = { photoId, dimming: 25, opacity: 80 };
  const wallAppearance = { theme: 'dark', wallpaper };
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ revision: 3, preferences, wallAppearance: { theme: 'dark' } }))
    .mockResolvedValueOnce(Response.json({ revision: 4, preferences, wallAppearance }))
    .mockResolvedValueOnce(Response.json({ revision: 5, preferences, wallAppearance: { theme: 'dark' } }));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', request);
  const container = document.createElement('div');
  const root = createRoot(container);
  const setActive = vi.fn();
  const click = (label: string) => act(async () => {
    Array.from(container.querySelectorAll('button')).find(button => (button.ariaLabel ?? button.textContent) === label)!.click();
  });
  try {
    await act(async () => root.render(<SystemPreferences section="appearance"
      wallpaperSource={{ ids: [photoId], error: '', setActive }}
      admin={{ configured: true, unlocked: true, requestUnlock: vi.fn(), authorize: action => action(), lock: vi.fn(), error: '' }} />));
    expect(setActive).not.toHaveBeenCalled();
    await click('Frosted glass');
    expect(setActive).toHaveBeenCalledWith(true);
    await click('Wallpaper photo 1');
    expect(container.querySelectorAll('input[type="range"]')).toHaveLength(2);
    await click('Discard');
    expect(setActive).toHaveBeenLastCalledWith(false);
    expect(request).toHaveBeenCalledTimes(1);
    await click('Frosted glass');
    await click('Wallpaper photo 1');
    await click('Apply');
    expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({ revision: 3, wallAppearance });
    await click('Default');
    await click('Apply');
    expect(JSON.parse(String(request.mock.calls[2][1]?.body))).toEqual({ revision: 4, wallAppearance: { theme: 'dark' } });
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
