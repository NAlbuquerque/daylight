// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { wallWeather } from '../../dev/wallFixtures';
import { defaultConfiguration } from '../../domain/dashboard';
import { WeatherOutlook } from './WeatherOutlook';

it('opens a complete day and keeps the chosen metric when navigating dates', () => {
  const data = wallWeather('clear', Date.parse('2026-12-22T13:00:00Z'), 'America/New_York');
  if (data.status !== 'ready' || !data.outlook) throw Error('Missing mock outlook');
  const container = document.createElement('div');
  const root = createRoot(container);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const { showModal, close } = HTMLDialogElement.prototype;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  try {
    act(() => root.render(<WeatherOutlook days={data.outlook!} current={data.current} today="2026-12-22"
      preferences={{ ...defaultConfiguration.regionalPreferences, locale: 'en-US' }} />));
    const rows = container.querySelectorAll<HTMLButtonElement>('li button');
    expect(rows).toHaveLength(10);
    act(() => rows[1].click());
    const sheet = container.querySelector('dialog')!;
    expect(sheet.open).toBe(true);
    expect(sheet.getAttribute('aria-label')).toContain('December 23');
    expect(sheet.querySelector('input')?.max).toBe('23');
    const humidity = [...sheet.querySelectorAll('button')].find(button => button.textContent === 'Humidity')!;
    act(() => humidity.click());
    act(() => sheet.querySelector<HTMLButtonElement>('[aria-label="Next day"]')!.click());
    expect(sheet.getAttribute('aria-label')).toContain('December 24');
    expect(humidity.getAttribute('aria-pressed')).toBe('true');
    expect(sheet.querySelector('input')?.getAttribute('aria-valuetext')).toContain('%');
  } finally {
    act(() => root.unmount());
    Object.assign(HTMLDialogElement.prototype, { showModal, close });
    vi.unstubAllGlobals();
  }
});
