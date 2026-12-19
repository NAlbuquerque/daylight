import { setTimeout as delay } from 'node:timers/promises';
import type { RecordingNotes } from '../src/modules/sonos/types.ts';

type Track = { title: string; artist: string; album: string };
type Recording = {
  id: string;
  title: string;
  'artist-credit'?: { name?: string; artist?: { name: string }; joinphrase?: string }[];
  'first-release-date'?: string;
  releases?: { title: string }[];
};
type Relation = { type: string; artist?: { name: string }; attributes?: string[] };

const normalized = (value: string) => value.normalize('NFKC').toLowerCase().trim();
const quoted = (value: string) => '"' + value.replace(/["\\]/g, '\\$&') + '"';

export function musicBrainz(contact: string, request = fetch) {
  const cache = new Map<string, { expires: number; data: RecordingNotes }>();
  let pending: { key: string; data: Promise<RecordingNotes> } | undefined;
  let next = 0;

  async function read<T>(path: string): Promise<T> {
    if (next > Date.now()) await delay(next - Date.now());
    next = Date.now() + 1100;
    const response = await request('https://musicbrainz.org/ws/2/recording' + path, {
      headers: { 'User-Agent': `Daylight/1.0 ( ${contact} )` },
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) throw new Error('MusicBrainz unavailable');
    return await response.json() as T;
  }

  async function lookup({ title, artist, album }: Track): Promise<RecordingNotes> {
    const query = `recording:${quoted(title)} AND artist:${quoted(artist)} AND release:${quoted(album)}`;
    const result: { recordings: Recording[]; count: number } = await read('?' + new URLSearchParams({ query, fmt: 'json', limit: '10' }));
    if (result.count > result.recordings.length) return {};
    const matches = result.recordings.filter(item => normalized(item.title) === normalized(title)
      && normalized(item['artist-credit']?.map(c => (c.name ?? c.artist?.name ?? '') + (c.joinphrase ?? '')).join('') ?? '') === normalized(artist)
      && item.releases?.some(release => normalized(release.title) === normalized(album)));
    if (matches.length !== 1 || !/^[a-f0-9-]{36}$/.test(matches[0].id)) return {};
    const recording = matches[0];
    const year = recording['first-release-date']?.match(/^\d{4}/)?.[0];
    const detail: { relations: Relation[] } = await read('/' + recording.id + '?inc=artist-rels&fmt=json');
    const credit = detail.relations.find(r => r.type === 'instrument' && r.artist?.name && r.attributes?.length === 1
      && normalized(r.artist.name) !== normalized(artist));
    return { year, musician: credit?.artist?.name, instrument: credit?.attributes?.[0] };
  }

  return async (track: Track): Promise<RecordingNotes> => {
    const key = JSON.stringify(track);
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.data;
    if (pending?.key === key) return pending.data;
    if (pending) {
      await pending.data.catch(() => {});
      if (pending) return {};
    }
    const data = lookup(track);
    pending = { key, data };
    try {
      const notes = await data;
      if (cache.size >= 256) cache.delete(cache.keys().next().value!);
      cache.set(key, { expires: Date.now() + 86_400_000, data: notes });
      return notes;
    } finally {
      pending = undefined;
    }
  };
}
