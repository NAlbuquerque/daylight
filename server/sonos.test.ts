import { expect, it, vi } from 'vitest';
import { createSonos } from './sonos.ts';

it('shows and controls a standalone speaker when the configured speaker is idle', async () => {
  let transport = 'PLAYING';
  let uri = 'sample-first';
  let muted = false;
  let elapsed = '00:00:34';
  let nextElapsed: string | undefined;
  let staleRead = false;
  let ignoreSeek = false;
  const seed = '192.168.1.10';
  const speaker = '192.168.1.12';
  const request = vi.fn<typeof fetch>(async (url, options) => {
    const action = new Headers(options?.headers).get('SOAPAction')?.split('#')[1]?.replace('"', '');
    const host = new URL(String(url)).hostname;
    const soap = (body: string) => new Response(`<Envelope><Body>${body}</Body></Envelope>`);
    if (action === 'GetZoneGroupState') {
      return soap(`<ZoneGroupState><![CDATA[<ZoneGroups>
        <ZoneGroup Coordinator="seed"><ZoneGroupMember UUID="seed" ZoneName="Kitchen" Location="http://${seed}:1400/device"/></ZoneGroup>
        <ZoneGroup Coordinator="speaker"><ZoneGroupMember UUID="speaker" ZoneName="Office" Location="http://${speaker}:1400/device"/></ZoneGroup>
      </ZoneGroups>]]></ZoneGroupState>`);
    }
    if (action === 'GetTransportInfo') {
      return soap(`<CurrentTransportState>${host === seed ? 'STOPPED' : transport}</CurrentTransportState>`);
    }
    expect(host).toBe(speaker);
    if (action === 'GetPositionInfo') {
      if (nextElapsed && !staleRead) {
        elapsed = nextElapsed;
        nextElapsed = undefined;
      }
      staleRead = false;
      return soap(`<Track>1</Track><TrackURI>${uri}</TrackURI><TrackDuration>00:04:00</TrackDuration><RelTime>${elapsed}</RelTime>`);
    }
    if (action === 'GetGroupMute') return soap(`<CurrentMute>${Number(muted)}</CurrentMute>`);
    if (action === 'SetGroupMute') {
      expect(options?.body).toContain('<DesiredMute>1</DesiredMute>');
      muted = true;
    }
    if (action === 'Seek') {
      const requested = ignoreSeek ? '00:03:00' : '00:02:00';
      expect(options?.body).toContain(`<Unit>REL_TIME</Unit><Target>${requested}</Target>`);
      if (!ignoreSeek) {
        nextElapsed = requested;
        staleRead = true;
      }
    }
    if (action === 'Pause') transport = 'PAUSED_PLAYBACK';
    return soap('<Result/>');
  });

  const sonos = createSonos(seed, request);
  const state = await sonos.state();
  expect(state).toMatchObject({ rooms: ['Office'], transport: 'PLAYING' });
  if (state.status !== 'ready' || !state.trackKey) throw new Error('Expected current track identity.');
  await sonos.seek(120, state.trackKey);
  expect(elapsed).toBe('00:02:00');
  transport = 'STOPPED';
  await expect(sonos.state()).resolves.toMatchObject({
    rooms: ['Office'], transport: 'TRANSITIONING', trackKey: state.trackKey,
    progress: { elapsed: 120, duration: 240 },
  });
  transport = 'PLAYING';
  uri = 'sample-second';
  await expect(sonos.seek(120, state.trackKey)).rejects.toThrow('The track changed');
  await expect(sonos.state()).resolves.not.toMatchObject({ trackKey: state.trackKey });
  await sonos.command('Pause');
  await expect(sonos.state()).resolves.toMatchObject({ rooms: ['Office'], transport: 'PAUSED_PLAYBACK' });
  await sonos.setVolume(30);
  await sonos.setMute(true);
  await expect(sonos.state()).resolves.toMatchObject({ rooms: ['Office'], muted: true });
  const current = await sonos.state();
  if (current.status !== 'ready' || !current.trackKey) throw new Error('Expected current track identity.');
  ignoreSeek = true;
  await expect(sonos.seek(180, current.trackKey)).rejects.toThrow('Sonos did not confirm the new playback position.');
  await expect(sonos.state()).resolves.toMatchObject({ transport: 'PAUSED_PLAYBACK', progress: { elapsed: 120 } });
});

it.each([
  ['/getaa?u=test', 'http://192.168.1.10:1400/getaa?u=test', undefined],
  ['https://sonosradio.imgix.net/station.png?w=200&amp;amp;mark=https%3A%2F%2Fimages.example.com%2Fcover.jpg',
    'https://images.example.com/cover.jpg', undefined],
  ['/getaa?u=test', undefined, 'Advertisements'],
])('resolves artwork from %s and controls the current group coordinator', async (art, artwork, streamContent) => {
  const soap = (content: string) => new Response(`<Envelope><Body>${content}</Body></Envelope>`);
  const topology = `<ZoneGroups>
    <ZoneGroup Coordinator="unrelated"><ZoneGroupMember UUID="unrelated" ZoneName="Office" Location="http://192.168.1.12:1400/xml/device_description.xml"/></ZoneGroup>
    <ZoneGroup Coordinator="leader">
      <ZoneGroupMember UUID="leader" ZoneName="Living Room" Location="http://192.168.1.10:1400/xml/device_description.xml"/>
      <ZoneGroupMember UUID="seed" ZoneName="Kitchen &amp; Dining" Location="http://192.168.1.11:1400/xml/device_description.xml"/>
    </ZoneGroup>
  </ZoneGroups>`;
  const request = vi.fn<typeof fetch>(async (url, options) => {
    const action = new Headers(options?.headers).get('SOAPAction');
    if (action?.includes('#GetZoneGroupState')) {
      expect(url).toBe('http://192.168.1.11:1400/ZoneGroupTopology/Control');
      return soap(`<ZoneGroupState><![CDATA[${topology}]]></ZoneGroupState>`);
    }
    if (action?.includes('GroupRenderingControl')) {
      expect(url).toBe('http://192.168.1.10:1400/MediaRenderer/GroupRenderingControl/Control');
      if (action.includes('#GetGroupVolume')) return soap('<CurrentVolume>25</CurrentVolume>');
      if (action.includes('#GetGroupMute')) return soap('<CurrentMute>0</CurrentMute>');
      if (action.includes('#SnapshotGroupVolume')) return soap('<SnapshotGroupVolumeResponse/>');
      expect(action).toContain('#SetGroupVolume');
      expect(options?.body).toContain('<DesiredVolume>30</DesiredVolume>');
      return soap('<SetGroupVolumeResponse/>');
    }
    expect(url).toBe('http://192.168.1.10:1400/MediaRenderer/AVTransport/Control');
    if (action?.includes('#GetTransportInfo')) return soap('<CurrentTransportState>PLAYING</CurrentTransportState>');
    if (action?.includes('#GetPositionInfo')) {
      return soap(`<TrackDuration>0:04:15</TrackDuration><RelTime>0:00:45</RelTime><TrackMetaData>&lt;DIDL-Lite&gt;&lt;dc:title&gt;Test &amp;amp; Track&lt;/dc:title&gt;&lt;dc:creator&gt;Test Artist&lt;/dc:creator&gt;&lt;upnp:albumArtURI&gt;${art}&lt;/upnp:albumArtURI&gt;${streamContent ? `&lt;r:streamContent&gt;${streamContent}&lt;/r:streamContent&gt;` : ''}&lt;/DIDL-Lite&gt;</TrackMetaData>`);
    }
    if (action?.includes('#GetMediaInfo')) return soap('<GetMediaInfoResponse/>');
    expect(action).toContain('#Pause');
    expect(options?.body).toContain('<InstanceID>0</InstanceID>');
    return soap('<PauseResponse/>');
  });
  const sonos = createSonos('192.168.1.11', request);
  await expect(sonos.state()).resolves.toEqual({
    status: 'ready', rooms: ['Living Room', 'Kitchen & Dining'], transport: 'PLAYING', volume: 25, muted: false,
    ...(!streamContent && { progress: { elapsed: 45, duration: 255 } }),
    title: streamContent ?? 'Test & Track', artist: streamContent ? '' : 'Test Artist', artwork,
  });
  await sonos.command('Pause');
  await sonos.setVolume(30);
  expect(request).toHaveBeenCalledTimes(11);
});

it.each([
  ['audio/flac', true, true, 204, 'Apple Music'],
  ['audio/mp4', false, false, 204, 'Apple Music'],
  ['audio/mpeg', false, false, 9, 'Spotify'],
  ['audio/mpeg', false, false, 303, 'Sonos Radio'],
])('shows available playback context for %s without guessing quality', async (mime, hasPlaylist, lossless, serviceId, service) => {
  const ip = '192.168.1.10';
  const uri = `x-sonos-http:song%3a123.mp4?sid=${serviceId}`;
  const request = vi.fn<typeof fetch>(async (_, options) => {
    const action = new Headers(options?.headers).get('SOAPAction');
    const soap = (body: string) => new Response(`<Envelope><Body>${body}</Body></Envelope>`);
    if (action?.includes('#GetZoneGroupState')) return soap(`<ZoneGroupState><![CDATA[<ZoneGroups>
      <ZoneGroup Coordinator="one"><ZoneGroupMember UUID="one" ZoneName="Kitchen" Location="http://${ip}:1400/device"/></ZoneGroup>
      </ZoneGroups>]]></ZoneGroupState>`);
    if (action?.includes('#GetTransportInfo')) return soap('<CurrentTransportState>PLAYING</CurrentTransportState>');
    if (action?.includes('#GetPositionInfo')) return soap(`<TrackURI>${uri}</TrackURI><TrackMetaData><![CDATA[
      <DIDL-Lite><item><dc:title>Track</dc:title>${serviceId === 303 ? '<upnp:artist>Test Artist</upnp:artist>' : '<dc:creator>Test Artist</dc:creator><upnp:album>Test Album</upnp:album>'}<dc:date>1995-03-01</dc:date>
      <res protocolInfo="sonos.com-http:*:${mime}:*">${uri}</res></item></DIDL-Lite>]]></TrackMetaData>`);
    if (action?.includes('#GetMediaInfo')) return hasPlaylist ? soap(`<CurrentURIMetaData><![CDATA[
      <DIDL-Lite><container><dc:title>Kitchen mix</dc:title><upnp:class>object.container.playlistContainer.#DEFAULT</upnp:class>
      </container></DIDL-Lite>]]></CurrentURIMetaData>`) : soap('<CurrentURI>x-rincon-queue:one#0</CurrentURI>');
    return soap('<Result/>');
  });

  const sonos = createSonos(ip, request);
  const current = await sonos.state();
  expect(sonos.recording('another-track')).toBeUndefined();
  if (current.status !== 'ready' || !current.trackKey) throw new Error('Missing track key');
  expect(sonos.recording(current.trackKey)).toEqual({ title: 'Track', artist: 'Test Artist', album: serviceId === 303 ? '' : 'Test Album' });
  expect(current).toMatchObject({
    status: 'ready',
    playbackContext: {
      album: serviceId === 303 ? undefined : 'Test Album', year: '1995', service,
      playlist: hasPlaylist ? 'Kitchen mix' : undefined,
      quality: lossless ? 'Lossless' : undefined,
    },
  });
});

it('reads favorite details from the existing browse response without exposing playback resources', async () => {
  const request = vi.fn<typeof fetch>(async () => new Response(`<Envelope><Body>
    <Result><![CDATA[<DIDL-Lite>
      <item id="a"><title>Evening</title><res>x-rincon-cpcontainer:mix?sid=204&amp;token=private</res>
        <description>Quiet selections</description><resMD>&lt;DIDL-Lite&gt;&lt;container&gt;
          &lt;class&gt;object.container.playlistContainer&lt;/class&gt;&lt;creator&gt;Editor&lt;/creator&gt;
        &lt;/container&gt;&lt;/DIDL-Lite&gt;</resMD>
      </item>
      <item id="b"><title>Record</title><res>album?sid=9</res><contentService name="Local Service"/>
        <artist>Quartet</artist><album>Record</album><date>2020-10-20</date><genre>Jazz</genre>
        <resMD>&lt;broken</resMD>
      </item>
      <item id="c"><title>Station</title><res>x-sonosapi-stream:test?sid=9999</res></item>
    </DIDL-Lite>]]></Result><NumberReturned>3</NumberReturned><TotalMatches>3</TotalMatches>
  </Body></Envelope>`));
  const items = await createSonos('192.168.1.11', request).favorites();
  expect(request).toHaveBeenCalledOnce();
  expect(items[0]).toMatchObject({ kind: 'Playlist', creator: 'Editor', service: 'Apple Music', description: 'Quiet selections' });
  expect(items[1]).toMatchObject({ service: 'Local Service', creator: 'Quartet', album: 'Record', year: '2020', genre: 'Jazz' });
  expect(items[2].service).toBeUndefined();
  expect(JSON.stringify(items)).not.toContain('private');
});

it('pages through favorites and plays radio and queue favorites on the coordinator', async () => {
  const seed = '192.168.1.11';
  const coordinator = '192.168.1.10';
  const soap = (content: string) => new Response(`<Envelope><Body>${content}</Body></Envelope>`);
  const writes: string[] = [];
  const request = vi.fn<typeof fetch>(async (url, options) => {
    const action = new Headers(options?.headers).get('SOAPAction')?.split('#')[1]?.replace('"', '');
    const body = String(options?.body);
    if (action === 'Browse') {
      expect(url).toBe(`http://${seed}:1400/MediaServer/ContentDirectory/Control`);
      expect(body).toContain('<ObjectID>FV:2</ObjectID>');
      const first = body.includes('<StartingIndex>0</StartingIndex>');
      if (!first) expect(body).toContain('<StartingIndex>1</StartingIndex>');
      const items = first
        ? '<item id="FV:2/1"><dc:title>Jazz &amp; Soul</dc:title><res>x-sonosapi-stream:test?x=1&amp;y=2</res><upnp:albumArtURI>/getaa?u=test</upnp:albumArtURI><r:resMD>&lt;DIDL-Lite/&gt;</r:resMD></item>'
        : '<item id="FV:2/2"><dc:title>Morning Mix</dc:title><r:type>shortcut</r:type><res>x-rincon-cpcontainer:mix</res></item>'
          + '<item id="FV:2/3"><dc:title>Artist shortcut</dc:title><r:type>shortcut</r:type></item>';
      return soap(`<Result><![CDATA[<DIDL-Lite>${items}</DIDL-Lite>]]></Result><NumberReturned>${first ? 1 : 2}</NumberReturned><TotalMatches>3</TotalMatches>`);
    }
    if (action === 'GetZoneGroupState') {
      return soap(`<ZoneGroupState><![CDATA[<ZoneGroups><ZoneGroup Coordinator="RINCON_KITCHEN">
        <ZoneGroupMember UUID="RINCON_KITCHEN" ZoneName="Kitchen" Location="http://${coordinator}:1400/device"/>
        <ZoneGroupMember UUID="RINCON_SEED" ZoneName="Dining" Location="http://${seed}:1400/device"/>
        </ZoneGroup></ZoneGroups>]]></ZoneGroupState>`);
    }
    expect(url).toBe(`http://${coordinator}:1400/MediaRenderer/AVTransport/Control`);
    writes.push(action ?? '');
    if (action === 'SetAVTransportURI') {
      if (writes.includes('AddURIToQueue')) expect(body).toContain('<CurrentURI>x-rincon-queue:RINCON_KITCHEN#0</CurrentURI>');
      else {
        expect(body).toContain('<CurrentURI>x-sonosapi-stream:test?x=1&amp;y=2</CurrentURI>');
        expect(body).toContain('<CurrentURIMetaData>&lt;DIDL-Lite/&gt;</CurrentURIMetaData>');
      }
    }
    if (action === 'AddURIToQueue') {
      expect(body).toContain('<DesiredFirstTrackNumberEnqueued>0</DesiredFirstTrackNumberEnqueued><EnqueueAsNext>0</EnqueueAsNext>');
      expect(body).toContain('<EnqueuedURI>x-rincon-cpcontainer:mix</EnqueuedURI>');
      return soap('<FirstTrackNumberEnqueued>5</FirstTrackNumberEnqueued>');
    }
    if (action === 'Seek') expect(body).toContain('<Unit>TRACK_NR</Unit><Target>5</Target>');
    return soap('<Result/>');
  });
  const sonos = createSonos(seed, request);
  await expect(sonos.favorites()).resolves.toEqual([
    { id: 'FV:2/1', title: 'Jazz & Soul', kind: 'Station', artwork: `http://${seed}:1400/getaa?u=test`, playable: true, queueable: false },
    { id: 'FV:2/2', title: 'Morning Mix', playable: true, queueable: true },
    { id: 'FV:2/3', title: 'Artist shortcut', playable: false, queueable: false },
  ]);
  await expect(sonos.playFavorite('FV:2/3')).resolves.toBe(false);
  await expect(sonos.playFavorite('FV:2/deleted')).resolves.toBe(false);
  expect(writes).toEqual([]);
  await expect(sonos.playFavorite('FV:2/1', undefined, 'append')).resolves.toBe(false);
  await expect(sonos.playFavorite('FV:2/2', undefined, 'append')).resolves.toBe(true);
  expect(writes.splice(0)).toEqual(['AddURIToQueue']);
  await expect(sonos.playFavorite('FV:2/1')).resolves.toBe(true);
  expect(writes.splice(0)).toEqual(['SetAVTransportURI', 'Play']);
  await expect(sonos.playFavorite('FV:2/2')).resolves.toBe(true);
  expect(writes).toEqual(['AddURIToQueue', 'SetAVTransportURI', 'Seek', 'Play']);
});

it('controls selected rooms and transfers coordination while regrouping', async () => {
  const kitchen = { id: 'kitchen', ip: '192.168.1.10', name: 'Kitchen' };
  const living = { id: 'living', ip: '192.168.1.11', name: 'Living Room' };
  const office = { id: 'office', ip: '192.168.1.12', name: 'Office' };
  const den = { id: 'den', ip: '192.168.1.13', name: 'Den' };
  const rooms = [kitchen, living, office, den];
  const groups = new Map([[kitchen.id, [kitchen, living]], [office.id, [office, den]]]);
  const writes: string[][] = [];
  const request = vi.fn<typeof fetch>(async (url, options) => {
    const action = new Headers(options?.headers).get('SOAPAction')?.split('#')[1]?.replace('"', '');
    const ip = new URL(String(url)).hostname;
    const room = rooms.find((room) => room.ip === ip)!;
    const body = String(options?.body);
    const soap = (xml: string) => new Response(`<Envelope><Body>${xml}</Body></Envelope>`);
    if (String(url).endsWith('/xml/device_description.xml')) {
      return new Response(`<root><device><modelName>Sonos ${room === living ? 'Beam' : 'One'}</modelName></device></root>`);
    }
    if (action === 'GetZoneGroupState') return soap(`<ZoneGroupState><![CDATA[<ZoneGroups>${Array.from(groups, ([id, members]) => (
      `<ZoneGroup Coordinator="${id}">${members.map(({ id, ip, name }) => (
        `<ZoneGroupMember UUID="${id}" ZoneName="${name}" Location="http://${ip}:1400/device"/>`
      )).join('')}</ZoneGroup>`
    )).join('')}</ZoneGroups>]]></ZoneGroupState>`);
    if (action === 'GetTransportInfo') return soap(`<CurrentTransportState>${room === kitchen ? 'PLAYING' : 'STOPPED'}</CurrentTransportState>`);
    if (action === 'GetPositionInfo') return soap('<TrackMetaData/>');
    if (action === 'GetGroupVolume') return soap('<CurrentVolume>26</CurrentVolume>');
    if (action === 'GetGroupMute') return soap('<CurrentMute>0</CurrentMute>');
    if (action === 'GetVolume') return soap(`<CurrentVolume>${room === living ? 38 : 24}</CurrentVolume>`);
    writes.push([room.id, action ?? '', body]);
    if (action === 'DelegateGroupCoordinationTo') {
      const next = body.match(/<NewCoordinator>([^<]+)<\/NewCoordinator>/)?.[1] ?? '';
      expect(body).toContain('<RejoinGroup>0</RejoinGroup>');
      const remaining = groups.get(room.id)!.filter(({ id }) => id !== room.id);
      groups.set(room.id, [room]);
      groups.set(next, remaining);
    } else if (action === 'BecomeCoordinatorOfStandaloneGroup') {
      const [group, members] = Array.from(groups).find(([, members]) => members.includes(room))!;
      groups.set(group, members.filter((member) => member !== room));
      groups.set(room.id, [room]);
    } else if (action === 'SetAVTransportURI') {
      const group = body.match(/x-rincon:([^<]+)/)?.[1] ?? '';
      groups.delete(room.id);
      groups.get(group)!.push(room);
    }
    return soap('<Result/>');
  });
  const sonos = createSonos(kitchen.ip, request);
  const soapCount = (action: string) => request.mock.calls.filter(([, options]) =>
    new Headers(options?.headers).get('SOAPAction')?.endsWith(`#${action}"`)).length;
  await expect(sonos.state(office.id, true, false)).resolves.toMatchObject({
    system: { selected: office.id, rooms: expect.arrayContaining([{ id: living.id, name: living.name, model: 'Sonos Beam' }]) },
  });
  expect(soapCount('GetVolume')).toBe(0);

  await expect(sonos.state(office.id, true)).resolves.toMatchObject({
    rooms: ['Office', 'Den'], transport: 'STOPPED', volume: 26,
    system: { selected: office.id, groups: [{ id: kitchen.id, members: [kitchen.id, living.id] }, { id: office.id, members: [office.id, den.id] }],
      rooms: expect.arrayContaining([{ id: living.id, name: living.name, volume: 38, model: 'Sonos Beam' }]) },
  });
  await sonos.state(office.id, true);
  expect(soapCount('GetZoneGroupState')).toBe(1);
  expect(soapCount('GetVolume')).toBe(rooms.length);
  await sonos.setRoomVolume(living.id, 44);
  await sonos.state(office.id, true);
  expect(soapCount('GetVolume')).toBe(rooms.length * 2);
  expect(request.mock.calls.filter(([url]) => String(url).endsWith('/xml/device_description.xml'))).toHaveLength(rooms.length);
  await sonos.setVolume(32, office.id);
  await expect(sonos.setRooms(kitchen.id, [kitchen.id], [office.id])).rejects.toThrow('group changed');
  expect(writes.map(([id, action]) => [id, action])).toEqual([
    ['living', 'SetVolume'], ['office', 'SnapshotGroupVolume'], ['office', 'SetGroupVolume'],
  ]);
  expect(writes[0][2]).toContain('<Channel>Master</Channel><DesiredVolume>44</DesiredVolume>');
  writes.length = 0;
  await expect(sonos.setRooms(kitchen.id, [kitchen.id, living.id], [office.id])).resolves.toBe(office.id);
  expect(writes.map(([id, action]) => [id, action])).toEqual([
    ['office', 'DelegateGroupCoordinationTo'], ['office', 'SetAVTransportURI'], ['living', 'BecomeCoordinatorOfStandaloneGroup'],
    ['kitchen', 'DelegateGroupCoordinationTo'],
  ]);
  expect(Array.from(groups.values()).flat()).toHaveLength(rooms.length);
  await expect(sonos.state(office.id)).resolves.toMatchObject({ rooms: ['Office'] });
  await sonos.command('Play', office.id);
  expect(writes.at(-1)?.slice(0, 2)).toEqual(['office', 'Play']);
});

it('browses and plays only verified tracks in the active local queue', async () => {
  const ip = '192.168.1.10';
  let source = 'x-rincon-queue:speaker#0';
  let playMode = 'NORMAL';
  let modeReads = 0;
  const modeWrites: string[] = [];
  let title = 'Second track';
  let artwork = '/getaa?u=cover';
  let current = 1;
  const commands: string[] = [];
  const request = vi.fn<typeof fetch>(async (_url, options) => {
    const action = new Headers(options?.headers).get('SOAPAction')?.split('#')[1]?.replace('"', '');
    const soap = (body: string) => new Response(`<Envelope><Body>${body}</Body></Envelope>`);
    if (action === 'GetZoneGroupState') return soap(`<ZoneGroupState><![CDATA[<ZoneGroups><ZoneGroup Coordinator="speaker">
      <ZoneGroupMember UUID="speaker" ZoneName="Kitchen" Location="http://${ip}:1400/device"/>
    </ZoneGroup></ZoneGroups>]]></ZoneGroupState>`);
    if (action === 'GetMediaInfo') return soap(`<CurrentURI>${source}</CurrentURI>`);
    if (action === 'GetTransportSettings') {
      modeReads++;
      if (!playMode) return new Response('', { status: 500 });
      return soap(`<PlayMode>${playMode}</PlayMode>`);
    }
    if (action === 'SetPlayMode') {
      playMode = String(options?.body).match(/<NewPlayMode>([^<]+)</)?.[1] ?? '';
      modeWrites.push(playMode);
      return soap('<Result/>');
    }
    if (action === 'GetPositionInfo') return soap(`<Track>${current}</Track>`);
    if (action === 'Browse') {
      expect(options?.body).toContain('<ObjectID>Q:0</ObjectID>');
      const start = Number(String(options?.body).match(/<StartingIndex>(\d+)</)?.[1]);
      const count = Number(String(options?.body).match(/<RequestedCount>(\d+)</)?.[1]);
      const items = ['<item id="Q:0/1"><title>First track</title><albumArtURI>http://other.test/cover</albumArtURI></item>', `<item id="Q:0/2">
        <title>${title}</title><creator>Artist</creator><res>sample-uri</res><albumArtURI>${artwork}</albumArtURI>
      </item>`];
      return soap(`<TotalMatches>2</TotalMatches><Result><![CDATA[<DIDL-Lite>${items.slice(start, start + count).join('')}</DIDL-Lite>]]></Result>`);
    }
    if (action === 'Seek') expect(options?.body).toContain('<Unit>TRACK_NR</Unit><Target>2</Target>');
    commands.push(action ?? '');
    return soap('<Result/>');
  });
  const sonos = createSonos(ip, request);
  const queue = await sonos.queue(0, 'speaker');
  expect(queue).toMatchObject({ status: 'ready', total: 2, current: 1, tracks: [
    { number: 1, title: 'First track' }, { number: 2, title: 'Second track', artist: 'Artist', artwork: `http://${ip}:1400/getaa?u=cover` },
  ] });
  if (queue.status !== 'ready') throw new Error('Expected a queue');
  expect(queue.tracks[0].artwork).toBeUndefined();
  await expect(sonos.queue(0, 'speaker', 1)).resolves.toMatchObject({
    status: 'ready', total: 2, current: 1, tracks: [{ number: 1, title: 'First track' }],
  });
  current = 2;
  await expect(sonos.queue('nearby', 'speaker', 3)).resolves.toMatchObject({
    status: 'ready', current: 2, tracks: [{ number: 1 }, { number: 2 }],
  });
  await expect(sonos.queue('current', 'speaker', 1)).resolves.toMatchObject({
    status: 'ready', current: 2, tracks: [{ number: 2 }],
  });
  expect(queue.shuffle).toBe(false);
  expect(modeReads).toBe(4);
  playMode = '';
  await expect(sonos.queue(0, 'speaker')).resolves.toMatchObject({ status: 'ready', shuffle: undefined });
  playMode = 'REPEAT_ALL';
  await expect(sonos.setShuffle(true, 'speaker')).resolves.toBe(true);
  await expect(sonos.queue(0, 'speaker')).resolves.toMatchObject({ shuffle: true });
  await sonos.setShuffle(true, 'speaker');
  await sonos.setShuffle(false, 'speaker');
  playMode = 'REPEAT_ONE';
  await sonos.setShuffle(true, 'speaker');
  await sonos.setShuffle(false, 'speaker');
  playMode = 'NORMAL';
  await sonos.setShuffle(true, 'speaker');
  await sonos.setShuffle(false, 'speaker');
  playMode = 'UNKNOWN';
  await expect(sonos.setShuffle(true, 'speaker')).resolves.toBe(false);
  expect(modeWrites).toEqual(['SHUFFLE', 'REPEAT_ALL', 'SHUFFLE_REPEAT_ONE', 'REPEAT_ONE', 'SHUFFLE_NOREPEAT', 'NORMAL']);
  const key = queue.tracks[1].key;
  artwork = 'https://example.test/new-cover.jpg';
  await expect(sonos.playQueueTrack(2, key, 'speaker')).resolves.toBe(true);
  title = 'Replaced track';
  await expect(sonos.playQueueTrack(2, key, 'speaker')).resolves.toBe(false);
  source = 'x-sonosapi-stream:station';
  const readsBeforeRadio = modeReads;
  await expect(sonos.setShuffle(true, 'speaker')).resolves.toBe(false);
  expect(modeReads).toBe(readsBeforeRadio);
  await expect(sonos.playQueueTrack(2, key, 'speaker')).resolves.toBe(false);
  await expect(sonos.queue(0, 'speaker')).resolves.toEqual({ status: 'unsupported' });
  expect(commands).toEqual(['Seek', 'Play']);
});
