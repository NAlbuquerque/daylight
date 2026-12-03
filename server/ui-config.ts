import type { IncomingMessage, ServerResponse } from 'node:http';
import { readArrangeHoldMs } from '../src/domain/uiConfig.ts';
import { homeAssistantConfigured } from './home-assistant.ts';
import { readWeatherLocation } from './weather.ts';

export function openUiConfigRoute(env: Record<string, string | undefined>) {
  const location = readWeatherLocation(env);
  const arrangeHoldMs = readArrangeHoldMs(env.HOMECALENDAR_ARRANGE_HOLD_MS);
  const status = (configured: unknown) => configured ? 'Configured' : 'Not configured';
  const body = JSON.stringify({
    arrangeHoldMs,
    setup: [
      { label: 'Weather location', value: location ? location.label || `${location.latitude}, ${location.longitude}` : 'Not configured' },
      { label: 'iCloud Calendar', value: status(env.HOMECALENDAR_ICLOUD_ACCOUNT && env.HOMECALENDAR_ICLOUD_APP_PASSWORD) },
      { label: 'Travel estimates', value: status(env.HOMECALENDAR_GOOGLE_MAPS_KEY && env.HOMECALENDAR_TRAVEL_ORIGIN) },
      { label: 'Home Assistant', value: status(homeAssistantConfigured(env)) },
      { label: 'Sonos', value: status(env.HOMECALENDAR_SONOS_IP) },
      { label: 'Edit PIN', value: status(env.HOMECALENDAR_PIN) },
      { label: 'Arrange hold delay', value: `${arrangeHoldMs} ms` },
    ],
  });
  return (request: IncomingMessage, response: ServerResponse) => {
    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' }).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(body);
  };
}
