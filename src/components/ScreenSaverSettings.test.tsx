// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { defaultConfiguration } from '../domain/dashboard';
import { defaultBoardProtection, defaultScreenSaver } from '../domain/screenSaver';
import { ScreenSaverSettings } from './ScreenSaverSettings';

it('offers rotation for multiple presets and saves start order separately from timing', async () => {
  const presets = ['Morning', 'Evening'].map((name, index) => ({
    name, id: String(index).padStart(16, '0'), board: { message: name },
  }));
  const snapshot = {
    revision: 4, preferences: defaultConfiguration.regionalPreferences, settings: defaultScreenSaver,
    board: { message: 'Current', presets },
  };
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(snapshot))
    .mockResolvedValueOnce(Response.json({ ...snapshot, revision: 5 }));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', request);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const button = (label: string) => [...container.querySelectorAll('button')].find((el) => el.textContent === label)!;
  const choose = (label: string, value: string) => {
    const select = [...container.querySelectorAll('select')].find((el) => el.labels?.[0].textContent?.startsWith(label))!;
    act(() => {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
  };
  try {
    await act(async () => root.render(<ScreenSaverSettings admin={{ configured: true, unlocked: true,
      authorize: (action) => action(), requestUnlock: vi.fn(), lock: vi.fn(), error: '' }} />));
    const toggle = [...container.querySelectorAll('label')].find((el) => el.textContent?.includes('Show notifications'))!;
    act(() => toggle.click());
    expect(container.textContent).not.toContain('Temporary notification duration');
    choose('Style', 'trivia');
    const topic = (name: string) => [...container.querySelectorAll('label')].find((el) => el.textContent === name)!.querySelector('input')!;
    expect(topic('Pop culture').checked).toBe(true);
    act(() => topic('Pop culture').click());
    expect(button('Preview Screen Saver').disabled).toBe(true);
    expect(button('Apply').disabled).toBe(true);
    act(() => topic('World events').click());
    expect(button('Preview Screen Saver').disabled).toBe(false);
    choose('Style', 'photos');
    expect(container.textContent).toContain('Photo library');
    expect(container.textContent).not.toContain('Screen protection');
    choose('Style', 'letter-board');
    const breaks = () => [...container.querySelectorAll('label')].find((el) => el.textContent?.includes('Photo breaks'))!;
    act(() => breaks().click());
    expect(container.textContent).not.toContain('Photo library');
    expect(button('Preview Screen Saver').disabled).toBe(true);
    choose('Style', 'clock');
    expect(button('Preview Screen Saver').disabled).toBe(false);
    expect(button('Apply').disabled).toBe(false);
    choose('Style', 'letter-board');
    act(() => breaks().click());
    act(() => button('Presets').click());
    expect(container.querySelector('details')?.open).toBe(true);
    expect(button('Apply').disabled).toBe(true);
    act(() => container.querySelector<HTMLInputElement>('[aria-label="Morning"]')!.click());
    expect(container.textContent).not.toContain('Board rotation');
    act(() => container.querySelector<HTMLInputElement>('[aria-label="Evening"]')!.click());
    expect(container.textContent).toContain('Board rotation');
    expect(container.querySelector('summary')?.textContent).toContain('2 selected');
    choose('On each start', 'random');
    choose('Change board', '10');
    choose('Change board', 'off');
    await act(async () => button('Apply').click());
    const form = request.mock.calls[1][1]?.body as FormData;
    expect(form.get('revision')).toBe('4');
    expect(JSON.parse(String(form.get('settings')))).toMatchObject({
      showNotifications: true, triviaTopics: ['world-events'],
      boardSource: { presetIds: presets.map(({ id }) => id), randomize: true },
      protection: { ...defaultBoardProtection, rotate: false, intervalMinutes: 10 },
    });
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
