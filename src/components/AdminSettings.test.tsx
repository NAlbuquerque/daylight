// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { defaultConfiguration } from '../domain/dashboard';
import { defaultTodaySettings } from '../modules/today/settings';
import { useAppTray } from './useAppTray';
import { SystemSettings } from './SystemSettings';
import { useSoftwareUpdate } from './useSoftwareUpdate';
import { ReleaseControls } from './AdminSettings';

it('reports manual checks, progress, reconnects and rollback even if GitHub is offline', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const admin = {
    configured: true, unlocked: true, error: '', authorize: (action: () => void) => action(),
    requestUnlock: vi.fn(), lock: vi.fn(),
  };
  function Screen() {
    const update = useSoftwareUpdate(true, admin);
    return <ReleaseControls admin={admin} update={update} />;
  }
  const release = { current: 'v1.0.0', latest: 'v1.0.1', enabled: true, available: true, checkedAt: Date.now() };
  let finishCheck!: (response: Response) => void;
  const manual = new Promise<Response>((resolve) => { finishCheck = resolve; });
  const failure = 'Update failed while checking that v1.0.1 starts (exit 7). The previous version was restored.';
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(release))
    .mockReturnValueOnce(manual)
    .mockResolvedValueOnce(Response.json({}, { status: 202 }))
    .mockResolvedValueOnce(Response.json({ updating: true, elapsedSeconds: 12, status: 'Step 2 of 8: downloading v1.0.1…' }))
    .mockRejectedValueOnce(new Error('offline'))
    .mockImplementation(async () => Response.json({ current: release.current, error: 'GitHub returned HTTP 503.', status: failure }));
  vi.stubGlobal('fetch', fetcher);
  const container = document.createElement('div');
  const root = createRoot(container);
  const click = (label: string) => act(async () => {
    [...container.querySelectorAll('button')].find((button) => button.textContent === label)!.click();
  });
  try {
    await act(async () => root.render(<Screen />));
    expect(container.textContent).toContain('Last checked');
    await click('Check for updates');
    expect(container.textContent).toContain('Checking GitHub');
    await act(async () => finishCheck(Response.json(release)));
    await click('Update to v1.0.1');
    await click('Install and restart');
    expect(container.textContent).toContain('Step 2 of 8');
    expect(container.textContent).toContain('12 seconds elapsed');
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(container.textContent).toContain('Reconnecting');
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(container.textContent).toContain(failure);
    expect(container.textContent).toContain('General log');
    expect(container.textContent).toContain('HTTP 503');
    expect(container.textContent).not.toContain('Reconnecting');
  } finally {
    await act(async () => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('shows a New badge in wall settings and removes it after checking an up-to-date Pi', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetcher = vi.fn<typeof fetch>(async (url) => {
    if (url === '/api/update') return Response.json({ current: 'v1.0.1', latest: 'v1.0.5', available: true });
    if (url === '/api/update?refresh=1') return Response.json({ current: 'v1.0.5', latest: 'v1.0.5', available: false });
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetcher);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    function Settings() {
      return <SystemSettings open dialogRef={null} onClose={vi.fn()}
        onHomeSettingsChange={vi.fn()} onSonosSettingsChange={vi.fn()} tray={useAppTray(false)}
        agenda={{ calendar: { calendars: [], data: { status: 'demo' } }, settings: defaultTodaySettings }}
        preferences={defaultConfiguration.regionalPreferences} layoutLocked={false} onTodaySettingsChange={vi.fn()}
        admin={{ configured: true, unlocked: true, error: '', authorize: vi.fn(), requestUnlock: vi.fn(), lock: vi.fn() }} />;
    }
    await act(async () => root.render(<Settings />));
    const trayTab = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(tab => tab.textContent?.trim() === 'App Tray');
    await act(async () => trayTab!.click());
    expect(container.querySelectorAll('.tray-settings input[type="checkbox"]')).toHaveLength(8);
    const tab = container.querySelector<HTMLButtonElement>('[role="tab"]:has(.update-badge)');
    expect(tab?.textContent).toContain('Software update');
    await act(async () => tab!.click());
    expect(container.querySelector('.update-target dd')?.textContent).toBe('v1.0.5');
    const check = [...container.querySelectorAll('button')].find(button => button.textContent === 'Check for updates');
    await act(async () => check!.click());
    expect(container.querySelector('.update-badge')).toBeNull();
    expect(container.querySelector('.update-target')).toBeNull();
    expect(container.querySelector('.update-versions dd')?.textContent).toBe('v1.0.5');
    expect(container.textContent).toContain('Daylight is up to date.');
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
