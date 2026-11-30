import { expect, it, vi } from 'vitest';
import { createSonos } from './sonos.ts';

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
    expect(action).toContain('#Pause');
    expect(options?.body).toContain('<InstanceID>0</InstanceID>');
    return soap('<PauseResponse/>');
  });
  const sonos = createSonos('192.168.1.11', request);
  await expect(sonos.state()).resolves.toEqual({
    status: 'ready', rooms: ['Living Room', 'Kitchen & Dining'], transport: 'PLAYING', volume: 25,
    ...(!streamContent && { progress: { elapsed: 45, duration: 255 } }),
    title: streamContent ?? 'Test & Track', artist: streamContent ? '' : 'Test Artist', artwork,
  });
  await sonos.command('Pause');
  await sonos.setVolume(30);
  expect(request).toHaveBeenCalledTimes(9);
});
