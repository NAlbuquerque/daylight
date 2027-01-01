import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, it } from 'vitest';
import { phoneOrigin } from './phone-origin';
import { openUiConfigRoute } from './ui-config';

it('shows current IPv4 addresses on the wall and requires LAN sessions for setup details', async () => {
  let address = '192.168.7.50';
  const ipv4 = { address: '127.0.0.1', family: 'IPv4', internal: true, netmask: '255.0.0.0', mac: '00:00:00:00:00:00', cidr: null } as const;
  const server = createServer(openUiConfigRoute({
    HOMECALENDAR_GEMINI_API_KEY: 'secret-key',
    HOMECALENDAR_HOST: '0.0.0.0', HOMECALENDAR_PORT: '4190', HOMECALENDAR_PIN: '012345',
  }, () => ({
    lo: [ipv4],
    eth0: [{ ...ipv4, address, internal: false }],
    wlan0: [{ ...ipv4, address, internal: false }],
  }), (request) => request.headers.cookie === 'admin=test', undefined, 'daylight')).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const endpoint = server.address();
    if (!endpoint || typeof endpoint === 'string') throw new Error('Expected a TCP address');
    const url = `http://127.0.0.1:${endpoint.port}/api/ui-config`;
    async function getConfig(headers?: Record<string, string>) {
      const response = await fetch(url, { headers });
      expect(response.ok).toBe(true);
      return await response.json() as { arrangeHoldMs: number; setup?: { label: string; value: string }[]; phoneConsole?: string[]; partyOrigins?: string[] };
    }
    expect((await getConfig()).setup).toContainEqual({ label: 'LAN IPv4 address', value: address });
    expect((await getConfig()).partyOrigins).toEqual(['http://192.168.7.50:4190']);
    address = '192.168.7.51';
    expect((await getConfig()).setup).toContainEqual({ label: 'LAN IPv4 address', value: address });
    expect((await getConfig()).phoneConsole).toEqual(['http://daylight.local:4190/?view=manage']);
    expect((await getConfig()).partyOrigins).toEqual(['http://192.168.7.51:4190']);
    const network = await getConfig({ 'X-Forwarded-For': '192.168.7.10' });
    expect(network.phoneConsole).toBeUndefined();
    expect(network.partyOrigins).toBeUndefined();
    expect(network.setup).toBeUndefined();
    expect(network).not.toHaveProperty('music');
    const wall = await getConfig();
    expect(wall).toMatchObject({ music: { available: { gemini: true }, defaults: { gemini: false } } });
    expect(JSON.stringify(wall)).not.toContain('secret-key');
    expect(network.arrangeHoldMs).toEqual(expect.any(Number));
    const admin = await getConfig({ 'X-Forwarded-For': '192.168.7.10', Cookie: 'admin=test' });
    expect(admin.partyOrigins).toBeUndefined();
    const networkRows = admin.setup;
    expect(networkRows).toContainEqual({ label: 'Gemini', value: 'Configured' });
    expect(networkRows).toContainEqual({ label: 'Gemini liner notes', value: 'Not configured' });
    expect(JSON.stringify(networkRows)).not.toContain('secret-key');
    expect(networkRows).not.toContainEqual(expect.objectContaining({ label: 'LAN IPv4 address' }));
    expect(networkRows).toContainEqual({ label: 'Home Assistant', value: 'Not configured' });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

it('uses the configured HTTPS origin for the phone QR code with a loopback server', async () => {
  const env = { HOMECALENDAR_PIN: '123456', HOMECALENDAR_CONSOLE_ORIGIN: 'https://daylight.example.test' };
  const server = createServer(openUiConfigRoute(env)).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
    const response = await fetch(`http://127.0.0.1:${address.port}/api/ui-config`);
    const config = await response.json();
    expect(config).toMatchObject({ phoneConsole: ['https://daylight.example.test/?view=manage'] });
    expect(config).not.toHaveProperty('partyOrigins');
    expect(() => openUiConfigRoute({ ...env, HOMECALENDAR_CONSOLE_ORIGIN: 'http://example.test' })).toThrow('HTTPS');
  } finally {
    server.close();
  }
});

it('uses a single local suffix for the configured Pi hostname and keeps HTTPS overrides', () => {
  expect(phoneOrigin({}, 'Daylight.local')).toBe('http://daylight.local:4173');
  expect(phoneOrigin({}, 'kitchen')).toBe('http://kitchen.local:4173');
  expect(phoneOrigin({ HOMECALENDAR_CONSOLE_ORIGIN: 'https://wall.example.test' }, 'daylight')).toBe('https://wall.example.test');
});
