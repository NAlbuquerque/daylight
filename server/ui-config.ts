import { phoneOrigin } from './phone-origin.ts';
import { musicDefaults } from './music-settings.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { onThisDevice } from './device-access.ts';
import { musicEnabled, readArrangeHoldMs } from '../src/domain/uiConfig.ts';
import { homeAssistantSetup } from './home-assistant.ts';
import { readWeatherLocation } from './weather.ts';

export function openUiConfigRoute(env: Record<string, string | undefined>, readInterfaces = networkInterfaces,
  unlocked: (request: IncomingMessage) => boolean = () => false, musicSettings = () => musicDefaults(env),
  device?: string) {
  const origin = phoneOrigin(env, device);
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
    let partyOrigins: string[] | undefined;
    const local = onThisDevice(request);
    if (local) {
      const addresses = Object.values(readInterfaces()).flatMap((entries) =>
        (entries ?? []).filter(({ family, internal }) => family === 'IPv4' && !internal).map(({ address }) => address),
      );
      const uniqueAddresses = [...new Set(addresses)];
      rows.unshift({ label: 'LAN IPv4 address', value: uniqueAddresses.join(', ') || 'No IPv4 network connection' });
      const host = env.HOMECALENDAR_HOST || '127.0.0.1';
      const bound = uniqueAddresses.filter(address => host === '0.0.0.0' || host === '::' || host === address);
      const reachable = origin?.startsWith('https:') || bound.length > 0;
      phoneConsole = origin && reachable && /^\d{6,}$/.test(env.HOMECALENDAR_PIN?.trim() ?? '')
        ? [origin + '/?view=manage'] : [];
      // Only offer a direct party QR for private LAN listeners. Never bypass a configured HTTPS proxy.
      if (phoneConsole.length && origin?.startsWith('http:')) {
        partyOrigins = bound.filter(address => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address))
          .map(address => {
            const url = new URL(origin);
            url.hostname = address;
            return url.origin;
          });
      }
    }
    const body = JSON.stringify({ arrangeHoldMs, ...((local || unlocked(request)) && { setup: rows, music }), phoneConsole, partyOrigins });
    response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(body);
  };
}
