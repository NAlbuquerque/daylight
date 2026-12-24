// @vitest-environment jsdom
import { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { PhoneConsole } from './PhoneConsole';

it.each(['shutdown', 'reboot', 'games'])('requires a PIN and explicit %s confirmation', async (action) => {
  const confirmation = action === 'games' ? 'Launch Games' : 'Confirm ' + action;
  const buttonLabel = action === 'games' ? 'Games' : action === 'reboot' ? 'Reboot Pi' : 'Shut down Pi';
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  Reflect.set(HTMLDialogElement.prototype, 'showModal', showModal);
  Reflect.set(HTMLDialogElement.prototype, 'close', function (this: HTMLDialogElement) { this.open = false; });
  const fetcher = vi.fn<typeof fetch>(async (url, options) => {
    switch (url) {
      case '/api/ui-config':
        return Response.json({ setup: [{ label: 'Gemini', value: 'Configured' }] });
      case '/api/family':
        return Response.json({ revision: 1, profiles: [] });
      case '/api/calendar-settings':
        return Response.json({ revision: 3, configured: true, available: true, calendars: [
          { id: 'mela', label: 'Mela', meals: options?.method === 'PUT', connected: options?.method === 'PUT', showInCalendar: false, countdown: 'off' },
        ] });
      case '/api/access':
        return Response.json({ configured: true, unlocked: options?.method === 'PUT' });
      case '/api/system?view=manage':
        return Response.json({ startedAt: Date.now(), version: 'v1.2.3', gamingDrive: 'ready', restartEnabled: true, shutdownEnabled: true, rebootEnabled: true, shutdownPending: false });
      case '/api/update':
        return Response.json({ current: 'v1.2.3', available: true, enabled: true, latest: 'v1.2.6' });
      case '/api/wall-video?view=remote':
        return options?.method === 'POST' ? Response.json({ accepted: true }, { status: 202 }) : Response.json({
          connected: true, playbackId: 'active-video', videoId: 'M7lc1UVf-VE', title: 'YouTube Player Demo',
          player: { status: 'playing', volume: 72, muted: false },
        });
      case '/api/games':
      case '/api/reboot':
      case '/api/shutdown':
        return Response.json({ startedAt: Date.now() }, { status: 202 });
      default:
        return new Response(null, { status: 404 });
    }
  });
  vi.stubGlobal('fetch', fetcher);
  const container = document.createElement('div');
  const root = createRoot(container);
  const button = (label: string) => [...container.querySelectorAll('button')].find((element) => element.textContent?.trim() === label);
  try {
    await act(async () => { root.render(<StrictMode><PhoneConsole /></StrictMode>); });
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(container.querySelector('dialog')?.open).toBe(true);
    expect(container.querySelector('nav')).toBeNull();
    expect(fetcher.mock.calls.every(([url]) => url === '/api/access')).toBe(true);

    await act(async () => {
      const input = container.querySelector('input');
      if (!input) throw new Error('Expected the edit PIN field');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '012345');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { button('Unlock')?.closest('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(fetcher).toHaveBeenCalledWith('/api/access', expect.objectContaining({ body: JSON.stringify({ action: 'unlock', pin: '012345' }) }));
    expect(container.querySelector('nav')).not.toBeNull();
    expect(button(buttonLabel)).toBeUndefined();
    const updateChecks = () => fetcher.mock.calls.filter(([url]) => url === '/api/update').length;
    const menuChecks = updateChecks();
    const updateItem = container.querySelector('.update-badge')?.closest('button');
    expect(updateItem?.textContent).toContain('Software update');
    expect(updateItem?.textContent).toContain('New');
    await act(async () => { updateItem!.click(); });
    expect(container.textContent).toContain('Running nowv1.2.3');
    expect(container.textContent).toContain('Update availablev1.2.6');
    expect(button('Update to v1.2.6')).toBeDefined();
    expect(updateChecks()).toBe(menuChecks);
    expect(button('Check for updates')).toBeDefined();
    await act(async () => { button('Back to Overview')!.click(); });
    await act(async () => { button('About')!.click(); });
    expect(container.textContent).toContain('Version 1.2.3');
    await act(async () => { button('Overview')!.click(); });
    await act(async () => { button('Raspberry Pi')!.click(); });
    await act(async () => { button(buttonLabel)?.click(); });
    expect(container.textContent).toContain(action === 'games' ? 'Restart System' : action === 'reboot' ? 'The Raspberry Pi will restart' : 'Use the Pi’s power button');
    expect(fetcher.mock.calls.some(([url]) => url === '/api/' + action)).toBe(false);
    await act(async () => { button('Cancel')?.click(); });
    expect(button(confirmation)).toBeUndefined();
    await act(async () => { button(buttonLabel)?.click(); });
    await act(async () => { button(confirmation)?.click(); });
    expect(fetcher).toHaveBeenCalledWith('/api/' + action, expect.objectContaining({ method: 'POST' }));
    expect(container.textContent).toContain(action === 'games' ? 'Games requested' : action === 'reboot' ? 'Reboot requested' : 'Shutdown requested');
    await act(async () => { button('Settings')?.click(); });
    expect(fetcher.mock.calls.some(([url]) => url === '/api/family')).toBe(false);
    await act(async () => { button('Family')!.click(); });
    expect(container.querySelector('#family-heading')?.textContent).toBe('Family');
    await act(async () => { button('Add person')!.click(); });
    expect(container.querySelector('.family-editor input[type=email]')).not.toBeNull();
    await act(async () => { button('Add person')!.click(); });
    expect(container.querySelectorAll('.family-editor fieldset')).toHaveLength(2);
    expect(container.querySelectorAll('.family-editor input[type=email]')).toHaveLength(1);
    const toggles = container.querySelectorAll<HTMLButtonElement>('.family-toggle');
    await act(async () => toggles[0].click());
    expect(toggles[0].getAttribute('aria-expanded')).toBe('true');
    expect(toggles[1].getAttribute('aria-expanded')).toBe('false');
    expect(fetcher.mock.calls.some(([url]) => url === '/api/calendar-settings')).toBe(false);
    await act(async () => { button('Discard')!.click(); });
    expect(container.querySelector('.family-editor fieldset')).toBeNull();
    await act(async () => { button('Back to Settings')!.click(); });
    await act(async () => { button('Integrations')!.click(); });
    expect(container.textContent).toContain('GeminiConfigured');
    expect(container.textContent).toContain('BatoceraDrive connected');
    await act(async () => { button('Find calendars')?.click(); });
    const picker = container.querySelector('.calendar-manager')!;
    await act(async () => { picker.querySelector<HTMLInputElement>('[aria-label="Connect Mela"]')!.click(); });
    expect(picker.querySelectorAll('input')[1].checked).toBe(false);
    await act(async () => { picker.querySelectorAll('input')[2].click(); });
    expect(picker.querySelector('select')?.value).toBe('off');
    await act(async () => { picker.querySelector<HTMLButtonElement>('[data-variant="primary"]')!.click(); });
    expect(fetcher).toHaveBeenCalledWith('/api/calendar-settings', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ revision: 3, calendars: [{ id: 'mela', showInCalendar: false, meals: true, countdown: 'off' }] }),
    }));
    expect(picker.textContent).toContain('Calendar settings saved.');
    expect(picker.textContent).not.toContain('Keep alerts until dismissed');
    await act(async () => { picker.querySelectorAll('input')[1].click(); });
    const persistence = picker.querySelectorAll('select')[1];
    expect(persistence.value).toBe('off');
    await act(async () => {
      persistence.value = 'marked';
      persistence.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(picker.textContent).toContain('put #sticky on its own line');
    await act(async () => { picker.querySelector<HTMLButtonElement>('[data-variant="primary"]')!.click(); });
    expect(fetcher).toHaveBeenCalledWith('/api/calendar-settings', expect.objectContaining({
      method: 'PUT', body: expect.stringContaining('"persistentAlerts":"marked"'),
    }));
    await act(async () => { button('Video')?.click(); });
    expect(container.querySelector('h2 a')?.textContent).toBe('YouTube Player Demo');
    expect(container.querySelector('button[aria-label="Pause"]')).not.toBeNull();
    await act(async () => { container.querySelector<HTMLButtonElement>('button[aria-label="Close video on wall"]')?.click(); });
    expect(fetcher).toHaveBeenCalledWith('/api/wall-video?view=remote', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ playbackId: 'active-video', command: { action: 'close' } }),
    }));
  } finally {
    act(() => root.unmount());
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
    vi.unstubAllGlobals();
  }
});

it('keeps appearance local and offers the browser install prompt once', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn(async (url) => Response.json(url === '/api/access'
    ? { configured: true, unlocked: true } : {}, { status: url === '/api/access' ? 200 : 404 })));
  const container = document.createElement('div');
  const root = createRoot(container);
  const click = async (label: string) => {
    const button = [...container.querySelectorAll('button')].find((element) => element.textContent?.trim() === label);
    expect(button).toBeDefined();
    await act(async () => button!.click());
  };
  try {
    await act(async () => root.render(<StrictMode><PhoneConsole /></StrictMode>));
    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt });
    await act(async () => { window.dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(true);
    await click('Settings');
    await click('This phone');
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Lilac"]')!.click());
    expect(document.documentElement.dataset.accent).toBe('lilac');
    expect(localStorage.getItem('home-calendar.accent')).toBe('lilac');
    await click('Dark');
    expect(document.documentElement.dataset.appearance).toBe('dark');
    expect(localStorage.getItem('home-calendar.appearance')).toBe('dark');
    expect(fetch).not.toHaveBeenCalledWith('/api/preferences', expect.objectContaining({ method: 'PUT' }));
    await click('Add to Home Screen');
    expect(prompt).toHaveBeenCalledOnce();
    expect(container.querySelector('.phone-preferences summary')).toBeTruthy();
    await act(async () => { window.dispatchEvent(new Event('appinstalled')); });
    expect(container.querySelector('.phone-preferences summary')).toBeNull();
    await click('System');
    expect(document.documentElement.dataset.appearance).toBe('system');
  } finally {
    act(() => root.unmount());
    delete document.documentElement.dataset.accent;
    localStorage.removeItem('home-calendar.accent');
    delete document.documentElement.dataset.appearance;
    localStorage.removeItem('home-calendar.appearance');
    vi.unstubAllGlobals();
  }
});
