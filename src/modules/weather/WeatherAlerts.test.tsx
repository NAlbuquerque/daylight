// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { defaultConfiguration } from '../../domain/dashboard';
import { alertSections } from './alertSections';
import type { WeatherAlert } from './forecast';
import { WeatherAlerts } from './WeatherAlerts';

function renderAlert(fields: Partial<WeatherAlert>) {
  const container = document.createElement('div');
  const preferences = { ...defaultConfiguration.regionalPreferences, locale: 'en-US', timeZone: 'America/New_York' };
  container.innerHTML = renderToStaticMarkup(<WeatherAlerts preferences={preferences}
    alerts={[{ id: 'watch', event: 'Flood Watch', severity: 'Severe', ...fields }]} />);
  return container;
}

it('shows the event window, keeps instructions prominent and preserves the full bulletin', () => {
  const areas = 'Central and southern portions of the following counties, '.repeat(5);
  const description = `* WHAT...Flooding is\npossible.\n\n* WHERE...${areas}\n\n* WHEN...Wednesday evening.\n\n* IMPACTS...Roads may flood.`;
  const instruction = 'Monitor later forecasts.';
  const container = renderAlert({
    description, instruction, response: 'Prepare', urgency: 'Future', sender: 'NWS Mount Holly NJ',
    endsAt: Date.parse('2026-12-23T04:00-05:00'), onsetAt: Date.parse('2026-12-23T19:00-05:00'),
    eventEndsAt: Date.parse('2026-12-25T07:00-05:00'),
  });
  const summary = container.querySelector('summary')!.textContent;
  expect(summary).toContain('Dec 23');
  expect(summary).toContain('Dec 25');
  expect(summary).not.toContain('4:00');
  expect(container.querySelector('.weather-alert-action')?.textContent).toContain(instruction);
  expect(container.querySelector('.weather-alert-disclosure p')?.textContent).toContain(areas.trim());
  expect(container.querySelector('footer')?.textContent).toContain('NWS Mount Holly NJ');
  expect(container.querySelector('.weather-alert-original')?.textContent).toBe(description + '\n\n' + instruction);
});

it('keeps unstructured warnings and preserves text before or between recognized headings', () => {
  const text = 'A warning remains in effect.\r\nHAZARD...Hail.\r\nUNKNOWN...Other information.\r\nIMPACT...Damage possible.';
  expect(alertSections(text, 'County A')).toEqual([
    { title: 'Description', text: 'A warning remains in effect.' },
    { title: 'Hazard', text: 'Hail.\r\nUNKNOWN...Other information.' },
    { title: 'Impacts', text: 'Damage possible.' },
    { title: 'Affected areas', text: 'County A' },
  ]);
  const container = renderAlert({ description: 'An unstructured bulletin.', endsAt: Date.now() });
  expect(container.querySelector('summary')?.textContent).toContain('Bulletin expires');
  expect(container.querySelector('.weather-alert-section p')?.textContent).toBe('An unstructured bulletin.');
  expect(container.querySelector('.weather-alert-action')).toBeNull();
});
