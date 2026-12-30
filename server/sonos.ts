import { musicEnabled } from '../src/domain/uiConfig.ts';
import { musicDefaults } from './music-settings.ts';
import { providerWarning, type ModuleActivity } from './activity.ts';
import { openSleeves } from './sleeves.ts';
import { musicBrainzReader } from './musicbrainz.ts';
import { linerNotes } from './liner-notes.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIPv4 } from 'node:net';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { SaxesParser } from 'saxes';
import { sonosActions, sonosQueuePageSize, type SleeveArt, type RecordingNotes, type SonosQueue, type SonosQueueTrack, type SonosAction, type SonosFavorites, type SonosFavorite, type SonosPlaybackContext, type SonosRoom, type SonosState } from '../src/modules/sonos/types.ts';

const services = {
  ZoneGroupTopology: '/ZoneGroupTopology/Control',
  GroupRenderingControl: '/MediaRenderer/GroupRenderingControl/Control',
  RenderingControl: '/MediaRenderer/RenderingControl/Control',
  AVTransport: '/MediaRenderer/AVTransport/Control',
  ContentDirectory: '/MediaServer/ContentDirectory/Control',
};

function xmlText(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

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

function identifyTrack(ip: string, position: ReturnType<typeof readXml>) {
  const uri = position.find(({ name }) => name === 'TrackURI')?.text.trim();
  if (!uri || uri === 'NOT_IMPLEMENTED') return;
  const number = position.find(({ name }) => name === 'Track')?.text.trim();
  return createHash('sha256').update(JSON.stringify([ip, uri, number])).digest('hex');
}

const serviceIds = new Map([['204', 'Apple Music'], ['9', 'Spotify'], ['303', 'Sonos Radio']]);

function musicService(name: string | undefined, ...uris: (string | undefined)[]) {
  if (name?.trim()) return name.trim();
  for (const uri of uris) {
    const id = uri?.match(/[?&]sid=(\d+)(?:&|$)/)?.[1];
    if (id && serviceIds.has(id)) return serviceIds.get(id);
  }
}

function playbackContext(track: ReturnType<typeof readXml>, position: ReturnType<typeof readXml>, media: ReturnType<typeof readXml>): SonosPlaybackContext | undefined {
  const containerXml = media.find(({ name }) => name === 'CurrentURIMetaData')?.text.trim();
  let container: ReturnType<typeof readXml> = [];
  try { if (containerXml?.startsWith('<')) container = readXml(containerXml); } catch { /* The track is still usable. */ }
  const year = track.find(({ name }) => name === 'date')?.text.trim().match(/^([12]\d{3})(?:-|$)/)?.[1];
  const album = track.find(({ name }) => name === 'album')?.text.trim();
  const playlistContainer = container.find(({ name, text }) => name === 'class' && /^object\.container\.playlistContainer(?:\.|$)/.test(text.trim()));
  const playlist = playlistContainer ? container.find(({ name }) => name === 'title')?.text.trim() : undefined;
  const trackUri = position.find(({ name }) => name === 'TrackURI')?.text.trim();
  const mediaUri = media.find(({ name }) => name === 'CurrentURI')?.text.trim();
  const serviceName = [...track, ...container].find(({ name, attrs }) => name === 'contentService' && attrs.name?.trim())?.attrs.name.trim();
  const service = musicService(serviceName, trackUri, mediaUri);
  // A generic container type, such as audio/mp4, is shared by AAC and ALAC.
  const quality = track.some(({ name, text, attrs }) =>
    name === 'res' && (!text.trim() || !trackUri || text.trim() === trackUri)
    && /^audio\/(?:x-)?(?:flac|alac)$/i.test(attrs.protocolInfo?.split(':')[2] ?? '')) ? 'Lossless' : undefined;
  if (album || playlist || service || quality || year) return { album, playlist, service, quality, year };
}

type FavoriteResource = { item: SonosFavorite; uri: string; metadata: string; direct: boolean };
type Room = { ip: string; id: string; name?: string };

function readVolume(tags: ReturnType<typeof readXml>) {
  const value = tags.find(({ name }) => name === 'CurrentVolume')?.text.trim();
  return value && /^\d{1,3}$/.test(value) && Number(value) <= 100 ? Number(value) : undefined;
}

function readFavorites(xml: string, ip: string): FavoriteResource[] {
  const favorites: FavoriteResource[] = [];
  let id: string | undefined;
  let fields = new Map<string, string>();
  function addItem() {
    const title = fields.get('title');
    if (!id || !title) return;
    const metadata = fields.get('resMD') ?? '';
    let reference: ReturnType<typeof readXml> = [];
    // Some players truncate the nested metadata. Keep displaying the favorite.
    try { if (metadata.startsWith('<')) reference = readXml(metadata); } catch { /* Use the outer resource. */ }
    const detail = (key: string) => reference.find(({ name }) => name === key)?.text.trim() || fields.get(key);
    const resource = reference.find(({ name }) => name === 'res')?.text.trim();
    const source = fields.get('res') ?? resource ?? '';
    const playlist = /^x-rincon-cpcontainer:/i.test(source)
      || /^object\.container\.playlistContainer(?:\.|$)/.test(fields.get('class') ?? '')
      || reference.some(({ name, text }) => name === 'class' && /^object\.container\.playlistContainer(?:\.|$)/.test(text.trim()));
    const uri = fields.get('type') === 'shortcut' && !playlist ? '' : source;
    const direct = /^(?:x-sonosapi-(?:stream|radio|hls)|x-sonosprog-http|x-rincon-mp3radio|pndrradio|x-rincon-stream|x-sonos-htastream):/i.test(uri)
      || reference.some(({ name, text }) => name === 'class' && text.trim() === 'object.item.audioItem.audioBook');
    const mediaClass = reference.find(({ name }) => name === 'class')?.text.trim() ?? fields.get('class') ?? '';
    const kind = mediaClass.includes('.musicAlbum') ? 'Album'
      : mediaClass.includes('.playlistContainer') ? 'Playlist'
      : mediaClass.includes('.musicTrack') ? 'Track'
      : mediaClass.includes('.audioBroadcast') || /^(x-sonosapi-(stream|radio)|x-rincon-mp3radio|pndrradio):/i.test(uri)
        ? 'Station' : undefined;
    const serviceName = reference.find(({ name }) => name === 'contentService')?.attrs.name ?? fields.get('contentService');
    const service = musicService(serviceName, source, resource)
      ?? (/^x-file-cifs:/i.test(source) ? 'Music Library' : /^x-rincon-stream:/i.test(source) ? 'Line-In' : undefined);
    const item: SonosFavorite = {
      id, title, kind, service, playable: !!uri, queueable: !!uri && !direct,
      artwork: artworkUrl(fields.get('albumArtURI') ?? detail('albumArtURI'), ip),
      creator: detail('artist') || detail('creator'),
      album: detail('album'),
      year: detail('date')?.match(/^([12]\d{3})(?:-|$)/)?.[1],
      genre: detail('genre'),
      description: detail('description'),
    };
    favorites.push({ item, uri, metadata, direct });
  }
  for (const { name, attrs, parent, text } of readXml(xml)) {
    if (parent === 'DIDL-Lite' && (name === 'item' || name === 'container')) {
      addItem();
      id = attrs.id;
      fields = new Map();
    } else if (name === 'contentService' && attrs.name?.trim()) {
      fields.set(name, attrs.name.trim());
    } else if ((parent === 'item' || parent === 'container') && text.trim() && !fields.has(name)) {
      fields.set(name, text.trim());
    }
  }
  addItem();
  return favorites;
}

export function createSonos(seed: string, request = fetch) {
  async function soap(ip: string, service: keyof typeof services, action: string, args = '', timeout = 3000) {
    const urn = `urn:schemas-upnp-org:service:${service}:1`;
    const response = await request(`http://${ip}:1400${services[service]}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPAction: `"${urn}#${action}"` },
      body: `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:${action} xmlns:u="${urn}">${args}</u:${action}></s:Body></s:Envelope>`,
      redirect: 'error',
      signal: AbortSignal.timeout(timeout),
    });
    if (!response.ok) throw new Error(`Sonos ${action} returned ${response.status}.`);
    return readXml(await response.text());
  }

  async function groupsFromTopology() {
    const topology = await soap(seed, 'ZoneGroupTopology', 'GetZoneGroupState');
    const xml = topology.find(({ name }) => name === 'ZoneGroupState')?.text;
    if (!xml) throw new Error('Sonos returned no group topology.');
    const groups: { coordinator: string; members: Room[] }[] = [];
    for (const { name, attrs, parent } of readXml(xml)) {
      if (name === 'ZoneGroup') groups.push({ coordinator: attrs.Coordinator, members: [] });
      if (name !== 'ZoneGroupMember' || parent !== 'ZoneGroup' || !attrs.Location || !attrs.UUID) continue;
      if (!URL.canParse(attrs.Location)) continue;
      const location = new URL(attrs.Location);
      if (location.protocol !== 'http:' || location.port !== '1400' || !isIPv4(location.hostname)) continue;
      groups.at(-1)?.members.push({ ip: location.hostname, id: attrs.UUID,
        name: attrs.Invisible !== '1' ? attrs.ZoneName : undefined });
    }
    const current = groups.find(({ members }) => members.some(({ ip }) => ip === seed));
    if (!current?.members.some(({ id }) => id === current.coordinator)) throw new Error('Could not find the Sonos group coordinator.');
    return [current, ...groups.filter((entry) => entry !== current)].flatMap((entry) => {
      const coordinator = entry.members.find(({ id }) => id === entry.coordinator);
      if (!coordinator) return [];
      const members = entry.members.flatMap(({ id, ip, name }) => name ? [{ id, ip, name }] : []);
      return [{ ip: coordinator.ip, id: coordinator.id, rooms: members.map(({ name }) => name), members }];
    });
  }

  const instance = '<InstanceID>0</InstanceID>';
  let displayedIp: string | undefined;
  type Ready = Extract<SonosState, { status: 'ready' }>;
  let lastReady: Ready | undefined;
  let seekHold: { ip: string; until: number; snapshot: Ready } | undefined;

  async function transportState(ip: string) {
    const tags = await soap(ip, 'AVTransport', 'GetTransportInfo', instance);
    return tags.find(({ name }) => name === 'CurrentTransportState')?.text.trim() ?? '';
  }

  type Group = Awaited<ReturnType<typeof groupsFromTopology>>[number];
  let topologyCache: { until: number; lookup: Promise<Group[]> } | undefined;
  let volumeCache: {
    key: string;
    until: number;
    lookup: Promise<(number | undefined)[]>;
  } | undefined;

  function readTopology() {
    if (topologyCache && topologyCache.until > Date.now()) return topologyCache.lookup;
    const lookup = groupsFromTopology();
    topologyCache = { until: Date.now() + 12_000, lookup };
    void lookup.catch(() => { if (topologyCache?.lookup === lookup) topologyCache = undefined; });
    return lookup;
  }

  type SpeakerModel = { until: number; model?: string; lookup: Promise<string | undefined> };
  const speakerModels = new Map<string, SpeakerModel>();

  function readSpeakerModel({ id, ip }: Room) {
    const key = `${id}@${ip}`;
    const cached = speakerModels.get(key);
    if (cached && cached.until > Date.now()) return cached.lookup;
    const entry: SpeakerModel = {
      until: Date.now() + 60 * 60_000,
      model: cached?.model,
      lookup: request(`http://${ip}:1400/xml/device_description.xml`, {
        redirect: 'error', signal: AbortSignal.timeout(1200),
      }).then(async (response) => {
        if (!response.ok) throw new Error('Sonos description unavailable.');
        const model = readXml(await response.text()).find(({ name, parent }) => name === 'modelName' && parent === 'device')?.text.trim().slice(0, 100);
        if (model) entry.model = model;
        return entry.model;
      }).catch(() => {
        entry.until = Date.now() + 60_000;
        return entry.model;
      }),
    };
    speakerModels.delete(key);
    if (speakerModels.size >= 64) speakerModels.delete(speakerModels.keys().next().value!);
    speakerModels.set(key, entry);
    return entry.lookup;
  }

  function readRoomVolumes(rooms: Group['members']) {
    const key = JSON.stringify(rooms);
    if (volumeCache?.key === key && volumeCache.until > Date.now()) return volumeCache.lookup;
    const lookup = Promise.all(rooms.map(({ ip }) =>
      soap(ip, 'RenderingControl', 'GetVolume', instance + '<Channel>Master</Channel>')
        .then(readVolume).catch(() => undefined)));
    volumeCache = { key, until: Date.now() + 15_000, lookup };
    return lookup;
  }

  async function readRooms(groups: Group[], includeVolumes: boolean): Promise<SonosRoom[]> {
    const rooms = groups.flatMap(({ members }) => members);
    const [models, volumes] = await Promise.all([
      Promise.all(rooms.map(readSpeakerModel)),
      includeVolumes ? readRoomVolumes(rooms) : undefined,
    ]);
    return rooms.map(({ id, name }, index) => ({ id, name, model: models[index], volume: volumes?.[index] }));
  }

  function roomGroup(groups: Group[], target: string) {
    const group = groups.find(({ id, members }) => id === target || members.some((room) => room.id === target));
    if (!group) throw new Error('The Sonos room is no longer available.');
    return group;
  }

  async function displayedGroup(target?: string) {
    const groups = await groupsFromTopology();
    if (target) return roomGroup(groups, target);
    if (!displayedIp && groups[0]) return groups[0];
    const group = groups.find(({ ip }) => ip === displayedIp);
    if (!group) throw new Error('The displayed Sonos group changed.');
    return group;
  }

  async function browseFavorites() {
    const items = new Map<string, FavoriteResource>();
    let start = 0;
    for (;;) {
      const page = await soap(seed, 'ContentDirectory', 'Browse', '<ObjectID>FV:2</ObjectID>'
        + '<BrowseFlag>BrowseDirectChildren</BrowseFlag><Filter>*</Filter>'
        + `<StartingIndex>${start}</StartingIndex><RequestedCount>100</RequestedCount><SortCriteria/>`);
      const result = page.find(({ name }) => name === 'Result')?.text.trim();
      const returned = Number(page.find(({ name }) => name === 'NumberReturned')?.text);
      const total = Number(page.find(({ name }) => name === 'TotalMatches')?.text);
      if (!Number.isSafeInteger(returned) || returned < 0 || !Number.isSafeInteger(total) || total < 0
        || (returned > 0 && !result)) throw new Error('Sonos returned an invalid favorites page.');
      const previousSize = items.size;
      if (result) for (const favorite of readFavorites(result, seed)) items.set(favorite.item.id, favorite);
      start += returned;
      if (start >= total) return items;
      if (!returned || (start > returned && items.size === previousSize)) throw new Error('Sonos favorites pagination stalled.');
    }
  }

  // Each pair keeps the same repeat setting when shuffle changes.
  const playModes = [
    ['NORMAL', 'SHUFFLE_NOREPEAT'],
    ['REPEAT_ALL', 'SHUFFLE'],
    ['REPEAT_ONE', 'SHUFFLE_REPEAT_ONE'],
  ];

  async function readPlayMode(ip: string) {
    const settings = await soap(ip, 'AVTransport', 'GetTransportSettings', instance, 1000);
    const mode = settings.find(({ name }) => name === 'PlayMode')?.text.trim();
    const pair = mode && playModes.find((modes) => modes.includes(mode));
    return pair ? { pair, shuffle: mode === pair[1] } : undefined;
  }

  async function queueIsActive({ ip, id }: Group) {
    const media = await soap(ip, 'AVTransport', 'GetMediaInfo', instance);
    return media.some(({ name, text }) => name === 'CurrentURI' && text.trim() === `x-rincon-queue:${id}#0`);
  }

  async function browseQueue({ ip, id }: Group, start: number, count: number) {
    const page = await soap(ip, 'ContentDirectory', 'Browse', '<ObjectID>Q:0</ObjectID>'
      + '<BrowseFlag>BrowseDirectChildren</BrowseFlag><Filter>*</Filter>'
      + `<StartingIndex>${start}</StartingIndex><RequestedCount>${count}</RequestedCount><SortCriteria/>`);
    const result = page.find(({ name }) => name === 'Result')?.text.trim();
    const total = Number(page.find(({ name }) => name === 'TotalMatches')?.text);
    if (!Number.isSafeInteger(total) || total < 0) throw new Error('Sonos returned an invalid queue page.');
    const tracks: SonosQueueTrack[] = [];
    let fields: Record<string, string> | undefined;
    let artwork: string | undefined;
    function addTrack() {
      if (!fields) return;
      const number = start + tracks.length + 1;
      const key = createHash('sha256').update(JSON.stringify([id, number, fields])).digest('hex');
      tracks.push({ number, key, title: fields.title || 'Unknown track', artist: fields.creator || fields.artist, artwork });
    }
    for (const tag of result ? readXml(result) : []) {
      if (tag.name === 'item' && tag.parent === 'DIDL-Lite') {
        addTrack();
        fields = { id: tag.attrs.id || '' };
        artwork = undefined;
      } else if (fields && tag.parent === 'item' && tag.name === 'albumArtURI') {
        artwork ??= artworkUrl(tag.text.trim(), ip);
      } else if (fields && tag.parent === 'item' && ['title', 'creator', 'artist', 'res'].includes(tag.name)) {
        fields[tag.name] ??= tag.text.trim();
      }
    }
    addTrack();
    return { tracks, total };
  }

  async function updateRooms(target: string, expected: string[], ids: string[]) {
    const groups = await groupsFromTopology();
    const group = roomGroup(groups, target);
    const membership = new Set(group.members.map(({ id }) => id));
    const desired = new Set(ids);
    const rooms = groups.flatMap(({ members }) => members);
    const additions = rooms.filter(({ id }) => desired.has(id) && !membership.has(id));
    if (desired.size !== ids.length || !ids.length || ids.some((id) => !rooms.some((room) => room.id === id))) {
      throw new Error('The selected Sonos rooms changed.');
    }
    if (expected.length !== membership.size || new Set(expected).size !== membership.size
      || expected.some((id) => !membership.has(id))) throw new Error('The Sonos group changed.');

    async function delegate(from: Group, to: string) {
      await soap(from.ip, 'AVTransport', 'DelegateGroupCoordinationTo', instance
        + `<NewCoordinator>${xmlText(to)}</NewCoordinator><RejoinGroup>0</RejoinGroup>`);
    }
    async function confirmGroup(room: string, matches: (group: Group) => boolean) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const groups = await groupsFromTopology();
        const actual = groups.find(({ id, members }) => id === room || members.some(({ id }) => id === room));
        if (actual && matches(actual)) return;
        if (attempt < 4) await new Promise((resolve) => setTimeout(resolve, 200));
      }
      throw new Error('Sonos did not confirm the new group.');
    }
    for (const room of additions) {
      const from = roomGroup(await groupsFromTopology(), room.id);
      const successor = from.members.find(({ id }) => id !== room.id);
      if (from.id === room.id && successor) {
        await delegate(from, successor.id);
        await confirmGroup(room.id, ({ id, members }) => id === room.id && members.length === 1);
      }
      await soap(room.ip, 'AVTransport', 'SetAVTransportURI', instance
        + `<CurrentURI>x-rincon:${xmlText(group.id)}</CurrentURI><CurrentURIMetaData/>`);
      await confirmGroup(room.id, ({ id }) => id === group.id);
    }
    for (const { id, ip } of group.members) {
      if (id !== group.id && !desired.has(id)) await soap(ip, 'AVTransport', 'BecomeCoordinatorOfStandaloneGroup', instance);
    }
    const anchor = desired.has(group.id) ? group.id : ids[0];
    if (anchor !== group.id) await delegate(group, anchor);
    await confirmGroup(anchor, ({ members }) => members.length === desired.size && members.every(({ id }) => desired.has(id)));
    return anchor;
  }

  return {
    recording(key: string) {
      if (!key || lastReady?.trackKey !== key) return;
      const { title, artist, playbackContext } = lastReady;
      const album = playbackContext?.album ?? '';
      if (title && artist && Math.max(title.length, artist.length, album.length) <= 256) return { title, artist, album, duration: lastReady.progress?.duration };
    },
    async queue(start: number | 'nearby' | 'current', target?: string, count = sonosQueuePageSize): Promise<SonosQueue> {
      const group = await displayedGroup(target);
      if (!await queueIsActive(group)) return { status: 'unsupported' };
      const position = soap(group.ip, 'AVTransport', 'GetPositionInfo', instance).then((tags) => {
        const track = Number(tags.find(({ name }) => name === 'Track')?.text);
        return Number.isSafeInteger(track) && track > 0 ? track : undefined;
      });
      const page = typeof start === 'number' ? browseQueue(group, start, count) : position.then((current) => {
        const index = (current ?? 1) - 1;
        return browseQueue(group, start === 'nearby' ? Math.max(0, index - 1) : Math.floor(index / count) * count, count);
      });
      const [tracks, current, mode] = await Promise.all([page, position, readPlayMode(group.ip).catch(() => undefined)]);
      return { status: 'ready', ...tracks, current, shuffle: mode?.shuffle };
    },
    async setShuffle(enabled: boolean, target?: string) {
      const group = await displayedGroup(target);
      if (!await queueIsActive(group)) return false;
      const mode = await readPlayMode(group.ip);
      if (!mode) return false;
      if (mode.shuffle !== enabled) {
        await soap(group.ip, 'AVTransport', 'SetPlayMode', instance
          + `<NewPlayMode>${mode.pair[enabled ? 1 : 0]}</NewPlayMode>`);
      }
      return true;
    },
    async playQueueTrack(number: number, key: string, target?: string) {
      const group = await displayedGroup(target);
      if (!await queueIsActive(group)) return false;
      const { tracks } = await browseQueue(group, number - 1, 1);
      if (tracks[0]?.key !== key) return false;
      await soap(group.ip, 'AVTransport', 'Seek', instance + `<Unit>TRACK_NR</Unit><Target>${number}</Target>`);
      await soap(group.ip, 'AVTransport', 'Play', instance + '<Speed>1</Speed>');
      return true;
    },
    async favorites() {
      return Array.from((await browseFavorites()).values(), ({ item }) => item);
    },
    async playFavorite(id: string, target?: string, mode: 'play' | 'append' = 'play') {
      const [favorites, { ip, id: groupId }] = await Promise.all([browseFavorites(), displayedGroup(target)]);
      const favorite = favorites.get(id);
      if (!favorite?.uri || (mode === 'append' && !favorite.item.queueable)) return false;
      const setSource = (uri: string, metadata = '', timeout?: number) => soap(ip, 'AVTransport', 'SetAVTransportURI', instance
        + `<CurrentURI>${xmlText(uri)}</CurrentURI><CurrentURIMetaData>${xmlText(metadata)}</CurrentURIMetaData>`, timeout);
      if (favorite.direct) {
        await setSource(favorite.uri, favorite.metadata, 20_000);
      } else {
        const enqueued = await soap(ip, 'AVTransport', 'AddURIToQueue', instance + `<EnqueuedURI>${xmlText(favorite.uri)}</EnqueuedURI>`
          + `<EnqueuedURIMetaData>${xmlText(favorite.metadata)}</EnqueuedURIMetaData>`
          + '<DesiredFirstTrackNumberEnqueued>0</DesiredFirstTrackNumberEnqueued><EnqueueAsNext>0</EnqueueAsNext>', 20_000);
        if (mode === 'append') return true;
        const track = Number(enqueued.find(({ name }) => name === 'FirstTrackNumberEnqueued')?.text);
        if (!Number.isSafeInteger(track) || track < 1) throw new Error('Sonos did not return the queued track.');
        await setSource(`x-rincon-queue:${groupId}#0`);
        await soap(ip, 'AVTransport', 'Seek', instance + `<Unit>TRACK_NR</Unit><Target>${track}</Target>`);
      }
      seekHold = undefined;
      await soap(ip, 'AVTransport', 'Play', instance + '<Speed>1</Speed>');
      displayedIp = ip;
      return true;
    },
    async state(target?: string, includeRooms = false, includeVolumes = includeRooms): Promise<SonosState> {
      const [preferred, ...others] = await readTopology();
      if (!preferred) throw new Error('Sonos groups are unavailable.');
      const groups = [preferred, ...others.filter(({ members }) => members.length)];
      const hold = seekHold && seekHold.until > Date.now() ? seekHold : undefined;
      const pinned = target ? roomGroup(groups, target) : undefined;
      const heldGroup = hold && groups.find(({ ip }) => ip === hold.ip && (!pinned || pinned.ip === ip));
      let selected = pinned || heldGroup || preferred;
      let transport = await transportState(selected.ip).catch(() => undefined);
      if (!pinned && !heldGroup && transport !== 'PLAYING' && groups.length > 1) {
        const candidates = await Promise.all(groups.slice(1).map(async (group) => ({
          group, transport: await transportState(group.ip).catch(() => undefined),
        })));
        const active = candidates.find((entry) => entry.transport === 'PLAYING' && entry.group.ip === displayedIp)
          ?? candidates.find((entry) => entry.transport === 'PLAYING')
          ?? candidates.find((entry) => entry.transport === 'PAUSED_PLAYBACK' && entry.group.ip === displayedIp);
        if (active) {
          selected = active.group;
          transport = active.transport;
        }
      }
      if (heldGroup && hold && (!transport || transport === 'STOPPED' || transport === 'TRANSITIONING' || transport === 'NO_MEDIA_PRESENT')) {
        return hold.snapshot;
      }
      if (transport === undefined) throw new Error('Sonos transport is unavailable.');
      const { ip, rooms } = selected;
      const [position, volumeInfo, muteInfo, systemRooms, media] = await Promise.all([
        soap(ip, 'AVTransport', 'GetPositionInfo', instance).catch((error) => {
          if (heldGroup || transport === 'STOPPED' || transport === 'NO_MEDIA_PRESENT') return [];
          throw error;
        }),
        soap(ip, 'GroupRenderingControl', 'GetGroupVolume', instance).catch(() => []),
        soap(ip, 'GroupRenderingControl', 'GetGroupMute', instance).catch(() => []),
        includeRooms ? readRooms(groups, includeVolumes) : undefined,
        transport === 'PLAYING' || transport === 'PAUSED_PLAYBACK'
          ? soap(ip, 'AVTransport', 'GetMediaInfo', instance, 800).catch(() => [])
          : [],
      ]);
      const volume = readVolume(volumeInfo);
      const mute = muteInfo.find(({ name }) => name === 'CurrentMute')?.text.trim();
      const metadata = position.find(({ name }) => name === 'TrackMetaData')?.text;
      const track = metadata?.trim().startsWith('<') ? readXml(metadata.trim()) : [];
      const streamContent = track.find(({ name }) => name === 'streamContent')?.text.trim();
      const advertisement = /^advertisements?$/i.test(streamContent ?? '');
      const duration = trackSeconds(position.find(({ name }) => name === 'TrackDuration')?.text);
      const elapsed = trackSeconds(position.find(({ name }) => name === 'RelTime')?.text);
      const progress = !advertisement && duration && elapsed !== undefined
        ? { elapsed: Math.min(elapsed, duration), duration } : undefined;
      const trackKey = identifyTrack(ip, position);
      if (heldGroup && hold && !trackKey) return hold.snapshot;
      const sameSeekTrack = heldGroup && hold && trackKey === hold.snapshot.trackKey ? hold.snapshot : undefined;
      const context = advertisement ? undefined : playbackContext(track, position, media) ?? sameSeekTrack?.playbackContext;
      displayedIp = ip;
      lastReady = {
        ...(context && { playbackContext: context }),
        progress: progress || sameSeekTrack?.progress,
        ...(trackKey && { trackKey }),
        status: 'ready', rooms, volume,
        ...(systemRooms && { system: { selected: selected.id, rooms: systemRooms,
          groups: groups.filter(({ members }) => members.length).map(({ id, members }) => ({ id, members: members.map((room) => room.id) })) } }),
        ...(mute === '0' || mute === '1' ? { muted: mute === '1' } : {}),
        transport,
        title: advertisement ? 'Advertisements' : track.find(({ name }) => name === 'title')?.text.trim() || sameSeekTrack?.title || '',
        artist: advertisement ? '' : track.find(({ name }) => name === 'creator')?.text.trim() || track.find(({ name }) => name === 'artist')?.text.trim() || sameSeekTrack?.artist || '',
        artwork: advertisement ? undefined : artworkUrl(track.find(({ name }) => name === 'albumArtURI')?.text, ip) ?? sameSeekTrack?.artwork,
      };
      return lastReady;
    },
    async setRoomVolume(id: string, volume: number) {
      const rooms = (await groupsFromTopology()).flatMap(({ members }) => members);
      const room = rooms.find((room) => room.id === id);
      if (!room) throw new Error('The Sonos room is no longer available.');
      try {
        await soap(room.ip, 'RenderingControl', 'SetVolume', instance + `<Channel>Master</Channel><DesiredVolume>${volume}</DesiredVolume>`);
      } finally {
        volumeCache = undefined;
      }
    },
    async setRooms(target: string, expected: string[], ids: string[]) {
      try {
        return await updateRooms(target, expected, ids);
      } finally {
        topologyCache = undefined;
        volumeCache = undefined;
      }
    },
    async setVolume(volume: number, target?: string) {
      const { ip } = await displayedGroup(target);
      await soap(ip, 'GroupRenderingControl', 'SnapshotGroupVolume', instance);
      try {
        await soap(ip, 'GroupRenderingControl', 'SetGroupVolume', instance + `<DesiredVolume>${volume}</DesiredVolume>`);
      } finally {
        volumeCache = undefined;
      }
    },
    async setMute(mute: boolean, target?: string) {
      const { ip } = await displayedGroup(target);
      await soap(ip, 'GroupRenderingControl', 'SetGroupMute', instance + `<DesiredMute>${mute ? 1 : 0}</DesiredMute>`);
    },
    async command(action: SonosAction, target?: string) {
      const { ip } = await displayedGroup(target);
      await soap(ip, 'AVTransport', action, instance + (action === 'Play' ? '<Speed>1</Speed>' : ''));
    },
    async seek(seconds: number, trackKey: string, room?: string) {
      const { ip } = await displayedGroup(room);
      const position = await soap(ip, 'AVTransport', 'GetPositionInfo', instance);
      const duration = trackSeconds(position.find(({ name }) => name === 'TrackDuration')?.text);
      const previousElapsed = trackSeconds(position.find(({ name }) => name === 'RelTime')?.text);
      if (!duration || !Number.isSafeInteger(seconds) || seconds < 0 || seconds >= duration || identifyTrack(ip, position) !== trackKey) {
        throw new Error('The track changed or cannot be seeked.');
      }
      const target = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map((part) => String(part).padStart(2, '0')).join(':');
      const hold = lastReady?.trackKey === trackKey ? {
        ip, until: Date.now() + 6_000,
        snapshot: { ...lastReady, transport: 'TRANSITIONING', progress: { elapsed: seconds, duration } },
      } : undefined;
      seekHold = hold;
      try {
        await soap(ip, 'AVTransport', 'Seek', instance + `<Unit>REL_TIME</Unit><Target>${target}</Target>`);
        const acknowledgedAt = Date.now();
        for (const interval of [0, 250, 500, 1_000, 1_500]) {
          if (interval) await delay(interval);
          const observed = await soap(ip, 'AVTransport', 'GetPositionInfo', instance, 750).catch(() => []);
          const observedKey = identifyTrack(ip, observed);
          if (!observedKey) continue;
          if (observedKey !== trackKey) throw new Error('The track changed while seeking.');
          const elapsed = trackSeconds(observed.find(({ name }) => name === 'RelTime')?.text);
          if (elapsed === undefined || (elapsed === previousElapsed && elapsed !== seconds)) continue;
          const advance = Math.ceil((Date.now() - acknowledgedAt) / 1_000);
          if (elapsed >= seconds - 1 && elapsed <= seconds + advance + 1) return;
        }
        throw new Error('Sonos did not confirm the new playback position.');
      } catch (error) {
        if (seekHold === hold) seekHold = undefined;
        throw error;
      }
    },
  };
}

export function openSonosRoute(env: Record<string, string | undefined>, activity?: ModuleActivity, settings = () => musicDefaults(env)) {
  const contact = env.HOMECALENDAR_MUSICBRAINZ_CONTACT?.trim();
  const read = contact ? musicBrainzReader(contact) : undefined;
  const notes = linerNotes(env, fetch, read, providerWarning(activity, 'sonos'), undefined, settings);
  const seed = env.HOMECALENDAR_SONOS_IP?.trim();
  if (seed && !isIPv4(seed)) throw new Error('HOMECALENDAR_SONOS_IP must be a speaker IPv4 address.');
  const sonos = seed ? createSonos(seed) : undefined;
  let sleeves: ReturnType<typeof openSleeves> | undefined;
  if (sonos && read) {
    try { sleeves = openSleeves(env.HOMECALENDAR_DATA_DIR || '.homecalendar', read); }
    catch { console.warn('Sonos sleeve cache unavailable. Using speaker artwork.'); }
  }
  let writing = false;

  return async (request: IncomingMessage, response: ServerResponse) => {
    function send(code: number, body: SleeveArt | RecordingNotes | SonosState | SonosFavorites | SonosQueue | { error: string } | { enabled: boolean } | { target: string }) {
      response.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(body));
    }
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '')
      && /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(request.headers.host ?? '');
    if (request.method === 'GET' && request.url?.endsWith('?config')) return send(200, { enabled: !!sonos && local });
    if (!sonos || !local) return send(200, { status: 'disabled' });

    const query = new URL(request.url ?? '/', 'http://localhost').searchParams;
    const target = query.get('target') ?? undefined;
    if (request.method === 'GET' && query.has('scan')) {
      try {
        if (!musicEnabled(settings(), 'musicBrainz')) return send(404, {});
        const image = sleeves?.image(query.get('scan')!, query.get('side') ?? '');
        if (!image) return send(404, {});
        response.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400',
          'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' });
        return response.end(image);
      } catch { return send(503, {}); }
    }
    if (request.method === 'GET' && query.has('sleeve')) {
      const track = sonos.recording(query.get('sleeve')!);
      if (!sleeves || !track?.album || !musicEnabled(settings(), 'musicBrainz')) return send(200, {});
      try {
        const art = await sleeves.lookup(track);
        return send(200, musicEnabled(settings(), 'musicBrainz') ? art : {});
      }
      catch { return send(503, { error: 'Sleeve unavailable.' }); }
    }
    if (request.method === 'GET' && query.has('notes')) {
      const track = sonos.recording(query.get('notes') ?? '');
      if (!notes || !track) return send(200, {});
      try { return send(200, await notes(track)); }
      catch { return send(503, { error: 'Recording notes unavailable.' }); }
    }
    if (request.method === 'GET' && query.has('queue')) {
      const start = query.get('queue') || '0';
      const limit = query.get('count');
      const count = limit === null ? sonosQueuePageSize : Number(limit);
      const anchored = start === 'nearby' || start === 'current';
      if ((!anchored && !/^\d{1,8}$/.test(start)) || (limit !== null && !/^\d{1,2}$/.test(limit)) || count < 1 || count > sonosQueuePageSize) {
        return send(400, { error: 'Invalid queue page.' });
      }
      try { return send(200, await sonos.queue(anchored ? start : Number(start), target, count)); }
      catch { return send(503, { status: 'unavailable' }); }
    }
    if (request.method === 'GET' && query.has('favorites')) {
      try {
        return send(200, { status: 'ready', items: await sonos.favorites() });
      } catch {
        return send(503, { status: 'unavailable' });
      }
    }
    if (request.method === 'GET') {
      try {
        const state = await sonos.state(target, query.has('rooms'), query.has('rooms') && query.get('volumes') !== '0');
        if (!notes || !query.has('rooms') || state.status !== 'ready' || !sonos.recording(state.trackKey ?? '')) return send(200, state);
        const music = settings();
        const archive = musicEnabled(music, 'musicBrainz') && !!state.playbackContext?.album;
        return send(200, { ...state, musicRevision: music.revision,
          notesAvailable: archive || musicEnabled(music, 'gemini'), sleeveAvailable: archive && !!sleeves });
      }
      catch { return send(503, { status: 'unavailable' }); }
    }
    if (request.method !== 'POST') return send(405, { error: 'Method not allowed.' });
    if (!['http', 'https'].some((scheme) => request.headers.origin === `${scheme}://${request.headers.host}`)) {
      return send(403, { error: 'Open Daylight on the kiosk to control Sonos.' });
    }
    if (writing) return send(409, { error: 'Sonos is finishing another command.' });

    writing = true;
    try {
      const append = query.has('enqueueFavorite');
      const favorite = query.get(append ? 'enqueueFavorite' : 'favorite');
      const volume = query.get('volume');
      const mute = query.get('mute');
      const seek = query.get('seek');
      if (query.has('groupRooms')) {
        const validRoomId = (id: string) => /^[a-z0-9_:-]{1,128}$/i.test(id);
        const rooms = query.getAll('room');
        const expected = query.getAll('expected');
        if (!target || !validRoomId(target) || !rooms.length || !expected.length || ![...rooms, ...expected].every(validRoomId)) {
          return send(400, { error: 'Invalid Sonos room selection.' });
        }
        return send(200, { target: await sonos.setRooms(target, expected, rooms) });
      } else if (favorite !== null) {
        if (!favorite || favorite.length > 512) return send(400, { error: 'Invalid favorite.' });
        if (!await sonos.playFavorite(favorite, target, append ? 'append' : 'play')) return send(404, { error: 'Favorite is no longer playable.' });
      } else if (volume !== null) {
        if (!/^\d{1,3}$/.test(volume) || Number(volume) > 100) return send(400, { error: 'Invalid volume.' });
        const room = query.get('room');
        if (room !== null) await sonos.setRoomVolume(room, Number(volume));
        else await sonos.setVolume(Number(volume), target);
      } else if (mute !== null) {
        if (mute !== '0' && mute !== '1') return send(400, { error: 'Invalid mute setting.' });
        await sonos.setMute(mute === '1', target);
      } else if (query.has('shuffle')) {
        const shuffle = query.get('shuffle');
        if (shuffle !== '0' && shuffle !== '1') return send(400, { error: 'Invalid shuffle setting.' });
        if (!await sonos.setShuffle(shuffle === '1', target)) return send(409, { error: 'Shuffle is unavailable for this source.' });
      } else if (query.has('queueTrack')) {
        const number = query.get('queueTrack') ?? '';
        const key = query.get('queueKey') ?? '';
        if (!/^[1-9]\d{0,7}$/.test(number) || !/^[a-f0-9]{64}$/.test(key)) return send(400, { error: 'Invalid queue track.' });
        if (!await sonos.playQueueTrack(Number(number), key, target)) return send(409, { error: 'The Sonos queue changed.' });
      } else if (seek !== null) {
        const trackKey = query.get('trackKey') ?? '';
        if (!/^\d{1,9}$/.test(seek) || !/^[a-f0-9]{64}$/.test(trackKey)) return send(400, { error: 'Invalid seek position.' });
        await sonos.seek(Number(seek), trackKey, target);
      } else {
        const action = query.get('action') as SonosAction;
        if (!sonosActions.includes(action)) return send(400, { error: 'Invalid playback command.' });
        await sonos.command(action, target);
      }
      response.writeHead(204).end();
    } catch {
      send(503, { error: 'Sonos could not complete that command.' });
    } finally {
      writing = false;
    }
  };
}
