import { musicDefaults } from './music-settings.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { onThisDevice } from './device-access.ts';
import { musicEnabled, readArrangeHoldMs } from '../src/domain/uiConfig.ts';
import { homeAssistantSetup } from './home-assistant.ts';
import { readWeatherLocation } from './weather.ts';

export function openUiConfigRoute(env: Record<string, string | undefined>, readInterfaces = networkInterfaces,
  unlocked: (request: IncomingMessage) => boolean = () => false, musicSettings = () => musicDefaults(env)) {
  const consoleAddress = env.HOMECALENDAR_CONSOLE_ORIGIN?.trim();
  const consoleURL = consoleAddress ? new URL(consoleAddress) : undefined;
  if (consoleURL && (consoleURL.protocol !== 'https:' || consoleURL.username || consoleURL.password
    || consoleURL.pathname !== '/' || consoleURL.search || consoleURL.hash)) {
    throw new Error('HOMECALENDAR_CONSOLE_ORIGIN must be an HTTPS origin.');
  }
  const location = readWeatherLocation(env);
  const arrangeHoldMs = readArrangeHoldMs(env.HOMECALENDAR_ARRANGE_HOLD_MS);
  const status = (configured: unknown) => configured ? 'Configured' : 'Not configured';
  const home = homeAssistantSetup(env);
  const setup = [
    { label: 'Weather location', value: location ? location.label || `${location.latitude}, ${location.longitude}` : 'Not configured' },
    { label: 'iCloud Calendar', value: status(env.HOMECALENDAR_ICLOUD_ACCOUNT && env.HOMECALENDAR_ICLOUD_APP_PASSWORD) },
    { label: 'Travel estimates', value: status(env.HOMECALENDAR_GOOGLE_MAPS_KEY && env.HOMECALENDAR_TRAVEL_ORIGIN) },
    { label: 'Home Assistant', value: status(home.configured) },
    { label: 'Front door camera', value: status(home.camera) },
    { label: 'Doorbell', value: status(home.doorbell) },
    { label: 'Gemini', value: status(env.HOMECALENDAR_GEMINI_API_KEY?.trim()) },
    { label: 'Sonos', value: status(env.HOMECALENDAR_SONOS_IP) },
    { label: 'Edit PIN', value: status(env.HOMECALENDAR_PIN) },
    { label: 'Arrange hold delay', value: `${arrangeHoldMs} ms` },
  ];
  return (request: IncomingMessage, response: ServerResponse) => {
    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' }).end();
      return;
    }
    const music = musicSettings();
    const rows = [...setup,
      { label: 'Gemini liner notes', value: status(musicEnabled(music, 'gemini')) },
      { label: 'MusicBrainz', value: status(env.HOMECALENDAR_SONOS_IP?.trim() && musicEnabled(music, 'musicBrainz')) },
    ];
    let phoneConsole: string[] | undefined;
    const local = onThisDevice(request);
    if (local) {
      const addresses = Object.values(readInterfaces()).flatMap((entries) =>
        (entries ?? []).filter(({ family, internal }) => family === 'IPv4' && !internal).map(({ address }) => address),
      );
      const uniqueAddresses = [...new Set(addresses)];
      rows.unshift({ label: 'LAN IPv4 address', value: uniqueAddresses.join(', ') || 'No IPv4 network connection' });
      const host = env.HOMECALENDAR_HOST || '127.0.0.1';
      const port = env.HOMECALENDAR_PORT || '4173';
      phoneConsole = /^\d{6,}$/.test(env.HOMECALENDAR_PIN?.trim() ?? '')
        ? uniqueAddresses.filter((address) => host === '0.0.0.0' || host === '::' || host === address)
            .map((address) => `http://${address}:${port}/?view=manage`)
        : [];
      if (consoleURL && env.HOMECALENDAR_PIN) phoneConsole = [consoleURL.origin + '/?view=manage'];
    }
    const body = JSON.stringify({ arrangeHoldMs, ...((local || unlocked(request)) && { setup: rows, music }), phoneConsole });
    response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(body);
  };
}
