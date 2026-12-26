import { notesCache } from './notes-cache.ts';
import { ProviderError } from './activity.ts';
import { setTimeout as delay } from 'node:timers/promises';
import type { RecordingNotes } from '../src/modules/sonos/types.ts';

export type Track = { title: string; artist: string; album: string; duration?: number };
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
type Artist = { id: string; name: string };
type Relation = {
  type: string;
  artist?: Artist;
  attributes?: string[];
  begin?: string;
  end?: string;
  work?: { relations?: Relation[] };
  place?: { name: string };
};

const datePattern = /^\d{4}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$/;
const list = new Intl.ListFormat('en-US');
function credits(relations: Relation[], artist: string): RecordingNotes {
  // A medley can link to several works with different writers.
  const works = relations.filter(r => r.type === 'performance' && r.work);
  const writing = works.length === 1 ? works[0].work?.relations ?? [] : [];
  const writers = new Map<string, string>();
  for (const r of writing) {
    if (['composer', 'writer', 'lyricist'].includes(r.type) && r.artist?.id && r.artist.name) {
      writers.set(r.artist.id, r.artist.name);
    }
  }

  const players = new Map<string, { name: string; instruments: Set<string> }>();
  for (const r of relations) {
    if (r.type !== 'instrument' || !r.artist?.name || !r.attributes?.length) continue;
    // MusicBrainz mixes qualifiers and instruments in the same array.
    const instruments = r.attributes.filter(a => !/^(additional|guest|solo|lead|original|supporting|session)$/i.test(a));
    if (!instruments.length) continue;
    const id = r.artist.id || r.artist.name;
    const player = players.get(id) ?? { name: r.artist.name, instruments: new Set<string>() };
    for (const instrument of instruments) player.instruments.add(instrument);
    players.set(id, player);
  }

  const studios = new Set(relations.filter(r => r.type === 'recorded at').flatMap(r => r.place?.name || []));
  const producers = new Set(relations.filter(r => r.type === 'producer' && !r.attributes?.length)
    .flatMap(r => r.artist?.name || []));
  const ranked = [...players].sort(([a, x], [b, y]) =>
    Number(writers.has(b)) - Number(writers.has(a)) || y.instruments.size - x.instruments.size);
  function instruments(player: { instruments: Set<string> }) {
    return list.format([...player.instruments].slice(0, 3));
  }

  function withCredits(primary: RecordingNotes, featuredId?: string): RecordingNotes {
    const performers = ranked.filter(([id]) => id !== featuredId);
    const credits = performers.slice(0, 3)
      .map(([, player]) => `${player.name} — ${instruments(player)}`);
    if (producers.size) credits.push(`Produced by ${list.format(producers)}`);
    if (studios.size) credits.push(`Recorded at ${list.format(studios)}`);
    const additional = new Set(performers.slice(3).map(([, player]) => `${player.name} — ${list.format(player.instruments)}`));
    if (writers.size && !primary.note) additional.add(`Writing credits — ${list.format(writers.values())}`);
    const dates: NonNullable<RecordingNotes['dates']> = [];
    for (const r of relations) {
      if (r.artist?.name && ['vocal', 'engineer', 'mix', 'mastering', 'arranger', 'recording', 'conductor'].includes(r.type)) {
        const role = r.type === 'vocal' ? 'vocals' : r.type === 'recording' ? 'recording engineer' : r.type;
        additional.add(`${r.artist.name} — ${[...(r.attributes ?? []), role].join(' ')}`);
      }
      // Only date the session explicitly attached to the studio or producer.
      if (!r.begin || !datePattern.test(r.begin) || !['recorded at', 'producer'].includes(r.type)) continue;
      const role = r.type === 'producer' ? 'Produced' : 'Recorded';
      const end = r.end && r.end > r.begin && datePattern.test(r.end) ? r.end : undefined;
      if (!dates.some(d => d.role === role && d.begin === r.begin && d.end === end)) dates.push({ role, begin: r.begin, end });
    }
    return { ...primary, ...(credits.length && { credits }), ...(dates.length && { dates }),
      ...(additional.size && { additionalCredits: [...additional] }) };
  }

  if (writers.size && writers.size <= 3) {
    const roles = new Set(writing.map(r => r.type));
    const subject = roles.has('writer') || (roles.has('composer') && roles.has('lyricist')) ? 'the song'
      : roles.has('composer') ? 'the music' : 'the lyrics';
    for (const [id, player] of ranked) {
      if (!writers.has(id)) continue;
      const others = [...writers].filter(([key]) => key !== id).map(([, name]) => name);
      const action = others.length ? `co-wrote ${subject} with ${list.format(others)}` : `wrote ${subject}`;
      const note = `${player.name} ${action} and played ${list.format(player.instruments)} on this recording.`;
      if (note.length <= 150) return withCredits({ note }, id);
    }
    const note = `${list.format(writers.values())} wrote ${subject}.`;
    if (note.length <= 150) return withCredits({ note });
  }
  const player = ranked.find(([, p]) => normalized(p.name) !== normalized(artist)) ?? ranked[0];
  if (player) return withCredits({ musician: player[1].name, instrument: instruments(player[1]) }, player[0]);
  return withCredits({});
}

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

export function musicBrainzReader(contact: string, request = fetch) {
  let next = 0;
  let cooldown = 0;

  async function read<T>(path: string, retry = true): Promise<T> {
    // Reserve the first request after a busy response for its one retry.
    // Other consumers can fall back immediately instead of racing that retry.
    while (next > Date.now()) {
      if (retry && cooldown > Date.now()) throw new ProviderError('MusicBrainz cooldown');
      const wait = next - Date.now();
      // Let liner notes fall through to Gemini during a longer provider outage.
      if (wait > 4000) throw new ProviderError('MusicBrainz cooldown');
      await delay(wait);
    }
    next = Date.now() + 1500;
    const response = await request('https://musicbrainz.org/ws/2/' + path, {
      headers: { 'User-Agent': `Daylight/1.0 ( ${contact} )` },
      signal: AbortSignal.timeout(path.startsWith('release?') ? 12_000 : 3500),
    });
    if (response.status === 503 || response.status === 429) {
      // Covers and credits share this reader and the provider's rate limit.
      const header = response.headers.get('Retry-After')?.trim() ?? '';
      const requested = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
      const pause = Math.max(retry ? 3000 : 12_000, requested || 0);
      cooldown = Math.max(cooldown, Date.now() + pause);
      next = Math.max(next, cooldown);
      await response.body?.cancel();
      if (retry && pause <= 4000) return read<T>(path, false);
    }
    if (!response.ok) throw new ProviderError('HTTP ' + response.status);
    return await response.json() as T;
  }

  return read;
}

export type MusicBrainzReader = ReturnType<typeof musicBrainzReader>;

export async function sleeveReleases({ artist, album }: Track, read: MusicBrainzReader, format: 'vinyl' | 'CD' | 'Cassette') {
  const title = albumName(album, artist);
  const query = `release:${quoted(title)} AND artist:${quoted(artist)} AND format:${format === 'vinyl' ? '*Vinyl' : format}`;
  type Release = {
    id: string; title: string; status?: string; date?: string;
    'artist-credit'?: Recording['artist-credit']; media?: { format?: string }[];
  };
  const { releases } = await read<{ releases: Release[] }>('release?' + new URLSearchParams({ query, fmt: 'json', limit: '50' }));
  return releases.filter(r => /^[a-f0-9-]{36}$/.test(r.id) && r.status === 'Official'
    && normalized(albumName(r.title, artist)) === normalized(title)
    && normalized(r['artist-credit']?.map(c => (c.name ?? c.artist?.name ?? '') + (c.joinphrase ?? '')).join('') ?? '') === normalized(artist)
    && r.media?.some(m => format === 'vinyl' ? /vinyl/i.test(m.format ?? '') : m.format === format))
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')).map(r => r.id);
}

export function musicBrainz(contact: string, request = fetch, read = musicBrainzReader(contact, request), cache = notesCache()) {
  let pending: { key: string; data: Promise<RecordingNotes> } | undefined;
  async function lookup(track: Track): Promise<RecordingNotes> {
    const { title, artist, album } = track;
    const query = `recording:${quoted(songName(title))} AND artist:${quoted(artist)} AND release:${quoted(albumName(album, artist))}`;
    const result: { recordings: Recording[]; count: number } = await read('recording?' + new URLSearchParams({ query, fmt: 'json', limit: '50' }));
    if (result.count > result.recordings.length) return {};
    const recording = selectRecording(result.recordings, track);
    if (!recording || !/^[a-f0-9-]{36}$/.test(recording.id)) return {};
    const released = recording['first-release-date'];
    const year = released?.match(/^\d{4}/)?.[0];
    const detail: { relations: Relation[] } = await read('recording/' + recording.id + '?inc=artist-rels+work-rels+work-level-rels+place-rels&fmt=json');
    return { year, ...(released && released.length > 4 && datePattern.test(released) && { released }), ...credits(detail.relations, artist) };
  }

  return async (track: Track): Promise<RecordingNotes> => {
    const key = 'credits:' + JSON.stringify(track);
    const hit = cache.get(key);
    if (hit) return hit;
    if (pending?.key === key) return pending.data;
    if (pending) {
      await pending.data.catch(() => {});
      if (pending) throw Error('Recording lookup busy');
    }
    const data = lookup(track).then((notes): RecordingNotes => {
      const found = notes.note || notes.musician || notes.credits?.length || notes.additionalCredits?.length || notes.dates?.length;
      return { ...notes, lookups: [{ source: 'MusicBrainz', at: Date.now(),
        outcome: found ? 'Credits found' : notes.year ? 'Release date only' : 'No match' }] };
    });
    pending = { key, data };
    try {
      const notes = await data;
      cache.set(key, notes);
      return notes;
    } finally {
      pending = undefined;
    }
  };
}
