import { setTimeout as delay } from 'node:timers/promises';
import type { RecordingNotes } from '../src/modules/sonos/types.ts';

type Track = { title: string; artist: string; album: string; duration?: number };
type Recording = {
  id: string;
  length?: number;
  video?: boolean;
  disambiguation?: string;
  title: string;
  'artist-credit'?: { name?: string; artist?: { name: string }; joinphrase?: string }[];
  'first-release-date'?: string;
  releases?: { title: string }[];
};
type Relation = { type: string; artist?: { name: string }; attributes?: string[] };

const normalized = (value: string) => value.normalize('NFKC').toLowerCase().trim();
const quoted = (value: string) => '"' + value.replace(/["\\]/g, '\\$&') + '"';

// Streaming services often prefix compilations with the artist and append edition labels.
function albumName(album: string, artist: string) {
  const base = album.replace(/\s*(?:[([]|[-–—] )[^()[\]]*\b(?:edition|remaster(?:ed)?)\b[^()[\]]*[)\]]?$/i, '').trim();
  const prefix = base.slice(0, artist.length);
  const rest = base.slice(artist.length);
  return (normalized(prefix) === normalized(artist) && /^[\s:–—-]/.test(rest)
    ? rest.replace(/^[\s:–—-]+/, '') : base) || album;
}

const songName = (title: string) => title.replace(/(?:\b\p{L}\.){2,}\p{L}?/gu, initials => initials.replaceAll('.', ''));

function selectRecording(items: Recording[], { title, artist, album, duration }: Track) {
  const targetAlbum = normalized(albumName(album, artist));
  const matches = items.filter(item => !item.video && normalized(songName(item.title)) === normalized(songName(title))
    && normalized(item['artist-credit']?.map(c => (c.name ?? c.artist?.name ?? '') + (c.joinphrase ?? '')).join('') ?? '') === normalized(artist)
    && (!duration || !item.length || Math.abs(item.length - duration * 1000) <= 3000))
    .map(item => ({
      item,
      editions: item.releases?.filter(release => normalized(albumName(release.title, artist)) === targetAlbum).length ?? 0,
    })).filter(match => match.editions > 0);
  if (matches.length <= 1) return matches[0]?.item;

  // Prefer a recording only if it dominates editions of this specific album
  // and its running time agrees with Sonos.
  if (!duration) return;
  const [first, second] = matches.sort((a, b) => b.editions - a.editions);
  if (first.item.length && Math.abs(first.item.length - duration * 1000) <= 2000
    && !/\b(live|remix|demo|instrumental|karaoke)\b/i.test(first.item.disambiguation ?? '')
    && first.editions >= 5 * second.editions) return first.item;
}

export function musicBrainz(contact: string, request = fetch) {
  const cache = new Map<string, { expires: number; data: RecordingNotes }>();
  let pending: { key: string; data: Promise<RecordingNotes> } | undefined;
  let next = 0;

  async function read<T>(path: string, retry = true): Promise<T> {
    if (next > Date.now()) await delay(next - Date.now());
    next = Date.now() + 1100;
    const response = await request('https://musicbrainz.org/ws/2/recording' + path, {
      headers: { 'User-Agent': `Daylight/1.0 ( ${contact} )` },
      signal: AbortSignal.timeout(3500),
    });
    if (response.status === 503 && retry) {
      await response.body?.cancel();
      return read<T>(path, false);
    }
    if (!response.ok) throw new Error('MusicBrainz unavailable');
    return await response.json() as T;
  }

  async function lookup(track: Track): Promise<RecordingNotes> {
    const { title, artist, album } = track;
    const query = `recording:${quoted(songName(title))} AND artist:${quoted(artist)} AND release:${quoted(albumName(album, artist))}`;
    const result: { recordings: Recording[]; count: number } = await read('?' + new URLSearchParams({ query, fmt: 'json', limit: '50' }));
    if (result.count > result.recordings.length) return {};
    const recording = selectRecording(result.recordings, track);
    if (!recording || !/^[a-f0-9-]{36}$/.test(recording.id)) return {};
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
