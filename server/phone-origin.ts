import { hostname } from 'node:os';

export function phoneOrigin(env: Record<string, string | undefined>, device = hostname()) {
  const configured = env.HOMECALENDAR_CONSOLE_ORIGIN?.trim();
  if (configured) {
    const url = new URL(configured);
    if (url.protocol !== 'https:' || url.username || url.password
      || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('HOMECALENDAR_CONSOLE_ORIGIN must be an HTTPS origin.');
    }
    return url.origin;
  }
  const name = device.split('.')[0].toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(name) || name === 'localhost') return;
  return `http://${name}.local:${env.HOMECALENDAR_PORT || '4173'}`;
}
