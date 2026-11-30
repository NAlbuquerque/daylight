import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIPv4 } from 'node:net';
import { SaxesParser } from 'saxes';
import { sonosActions, type SonosAction, type SonosState } from '../src/modules/sonos/types.ts';

const services = {
  ZoneGroupTopology: '/ZoneGroupTopology/Control',
  GroupRenderingControl: '/MediaRenderer/GroupRenderingControl/Control',
  AVTransport: '/MediaRenderer/AVTransport/Control',
};

function readXml(xml: string) {
  const tags: { name: string; attrs: Record<string, string>; parent?: string; text: string }[] = [];
  const stack: (typeof tags)[number][] = [];
  const parser = new SaxesParser();
  parser.on('opentag', ({ name, attributes }) => {
    const tag = { name: name.split(':').at(-1)!, attrs: attributes, parent: stack.at(-1)?.name, text: '' };
    tags.push(tag);
    stack.push(tag);
  });
  const append = (value: string) => { stack[stack.length - 1].text += value; };
  parser.on('text', (value) => { if (stack.length) append(value); });
  parser.on('cdata', append);
  parser.on('closetag', () => { stack.pop(); });
  parser.write(xml).close();
  return tags;
}

function artworkUrl(path: string | undefined, ip: string) {
  if (!path?.trim()) return;
  const origin = `http://${ip}:1400`;
  try {
    const url = new URL(path, origin);
    if (url.username || url.password || (url.protocol !== 'https:' && url.origin !== origin)) return;
    if (url.hostname === 'sonosradio.imgix.net') {
      // Sonos Radio overlays the original cover on a small station thumbnail.
      const mark = url.searchParams.get('mark');
      const source = mark && URL.canParse(mark) ? new URL(mark) : undefined;
      if (source?.protocol === 'https:' && !source.username && !source.password) return source.href;
    }
    return url.href;
  } catch {
    return;
  }
}

function trackSeconds(value: string | undefined) {
  const parts = value?.trim().match(/^(\d+):([0-5]\d):([0-5]\d)$/);
  if (!parts) return undefined;
  const seconds = Number(parts[1]) * 3600 + Number(parts[2]) * 60 + Number(parts[3]);
  return Number.isSafeInteger(seconds) ? seconds : undefined;
}

export function createSonos(seed: string, request = fetch) {
  async function soap(ip: string, service: keyof typeof services, action: string, args = '') {
    const urn = `urn:schemas-upnp-org:service:${service}:1`;
    const response = await request(`http://${ip}:1400${services[service]}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPAction: `"${urn}#${action}"` },
      body: `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:${action} xmlns:u="${urn}">${args}</u:${action}></s:Body></s:Envelope>`,
      redirect: 'error',
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) throw new Error(`Sonos ${action} returned ${response.status}.`);
    return readXml(await response.text());
  }

  async function group() {
    const topology = await soap(seed, 'ZoneGroupTopology', 'GetZoneGroupState');
    const xml = topology.find(({ name }) => name === 'ZoneGroupState')?.text;
    if (!xml) throw new Error('Sonos returned no group topology.');
    const groups: { coordinator: string; rooms: string[]; members: { ip: string; id: string }[] }[] = [];
    for (const { name, attrs, parent } of readXml(xml)) {
      if (name === 'ZoneGroup') groups.push({ coordinator: attrs.Coordinator, rooms: [], members: [] });
      if (name !== 'ZoneGroupMember' || parent !== 'ZoneGroup' || !attrs.Location) continue;
      const location = new URL(attrs.Location);
      if (location.protocol !== 'http:' || location.port !== '1400' || !isIPv4(location.hostname)) continue;
      const current = groups.at(-1);
      current?.members.push({ ip: location.hostname, id: attrs.UUID });
      if (attrs.ZoneName && attrs.Invisible !== '1') current?.rooms.push(attrs.ZoneName);
    }
    const current = groups.find(({ members }) => members.some(({ ip }) => ip === seed));
    const ip = current?.members.find(({ id }) => id === current.coordinator)?.ip;
    if (!current || !ip) throw new Error('Could not find the Sonos group coordinator.');
    return { ip, rooms: current.rooms };
  }

  const instance = '<InstanceID>0</InstanceID>';
  return {
    async state(): Promise<SonosState> {
      const { ip, rooms } = await group();
      const [transport, position, volumeInfo] = await Promise.all([
        soap(ip, 'AVTransport', 'GetTransportInfo', instance),
        soap(ip, 'AVTransport', 'GetPositionInfo', instance),
        soap(ip, 'GroupRenderingControl', 'GetGroupVolume', instance).catch(() => []),
      ]);
      const rawVolume = volumeInfo.find(({ name }) => name === 'CurrentVolume')?.text.trim();
      const volume = rawVolume && /^\d{1,3}$/.test(rawVolume) && Number(rawVolume) <= 100
        ? Number(rawVolume) : undefined;
      const metadata = position.find(({ name }) => name === 'TrackMetaData')?.text;
      const track = metadata?.trim().startsWith('<') ? readXml(metadata.trim()) : [];
      const streamContent = track.find(({ name }) => name === 'streamContent')?.text.trim();
      const advertisement = /^advertisements?$/i.test(streamContent ?? '');
      const duration = trackSeconds(position.find(({ name }) => name === 'TrackDuration')?.text);
      const elapsed = trackSeconds(position.find(({ name }) => name === 'RelTime')?.text);
      const progress = !advertisement && duration && elapsed !== undefined
        ? { elapsed: Math.min(elapsed, duration), duration } : undefined;
      return {
        ...(progress && { progress }),
        status: 'ready', rooms, volume,
        transport: transport.find(({ name }) => name === 'CurrentTransportState')?.text ?? '',
        title: advertisement ? 'Advertisements' : track.find(({ name }) => name === 'title')?.text ?? '',
        artist: advertisement ? '' : track.find(({ name }) => name === 'creator')?.text ?? '',
        artwork: advertisement ? undefined : artworkUrl(track.find(({ name }) => name === 'albumArtURI')?.text, ip),
      };
    },
    async setVolume(volume: number) {
      const { ip } = await group();
      await soap(ip, 'GroupRenderingControl', 'SnapshotGroupVolume', instance);
      await soap(ip, 'GroupRenderingControl', 'SetGroupVolume', instance + `<DesiredVolume>${volume}</DesiredVolume>`);
    },
    async command(action: SonosAction) {
      const { ip } = await group();
      await soap(ip, 'AVTransport', action, instance + (action === 'Play' ? '<Speed>1</Speed>' : ''));
    },
  };
}

export function openSonosRoute(address?: string) {
  const seed = address?.trim();
  if (seed && !isIPv4(seed)) throw new Error('HOMECALENDAR_SONOS_IP must be a speaker IPv4 address.');
  const sonos = seed ? createSonos(seed) : undefined;

  return async (request: IncomingMessage, response: ServerResponse) => {
    function send(code: number, body: SonosState | { error: string } | { enabled: boolean }) {
      response.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(body));
    }
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '')
      && /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(request.headers.host ?? '');
    if (request.method === 'GET' && request.url?.endsWith('?config')) return send(200, { enabled: !!sonos && local });
    if (!sonos || !local) return send(200, { status: 'disabled' });

    try {
      if (request.method === 'GET') return send(200, await sonos.state());
      if (request.method !== 'POST') return send(405, { error: 'Method not allowed.' });
      if (!['http', 'https'].some((scheme) => request.headers.origin === `${scheme}://${request.headers.host}`)) {
        return send(403, { error: 'Open Daylight on the kiosk to control Sonos.' });
      }
      const query = new URL(request.url ?? '/', 'http://localhost').searchParams;
      const volume = query.get('volume');
      if (volume !== null) {
        if (!/^\d{1,3}$/.test(volume) || Number(volume) > 100) return send(400, { error: 'Invalid group volume.' });
        await sonos.setVolume(Number(volume));
      } else {
        const action = query.get('action') as SonosAction;
        if (!sonosActions.includes(action)) return send(400, { error: 'Invalid playback command.' });
        await sonos.command(action);
      }
      response.writeHead(204).end();
    } catch {
      send(503, request.method === 'GET' ? { status: 'unavailable' } : { error: 'Sonos could not complete that command.' });
    }
  };
}
