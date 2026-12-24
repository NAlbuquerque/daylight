import type { ReactNode } from 'react';
import type { RecordingNotes, SonosState } from './types';
import { Skeleton } from '../../ui/Skeleton';
import { StoryMark, storyTitles } from './StoryMark';
import { recordingCredit } from './useRecordingNotes';

function printedDate(value: string) {
  if (value.length === 4) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, {
    timeZone: 'UTC', year: 'numeric', month: 'short', day: value.length === 10 ? 'numeric' : undefined,
  });
}

export function RecordingBooklet({ track, notes, archived, zoom, children }: {
  zoom: boolean; children: ReactNode;
  track: Extract<SonosState, { status: 'ready' }>; notes?: RecordingNotes; archived: boolean;
}) {
  const facts = notes?.facts ?? [];
  const loadingCredits = track.notesAvailable && !notes;
  const credit = recordingCredit(notes);
  const lead = credit && !facts.some(fact => fact.text === credit) ? credit : undefined;
  const credits = [...(notes?.credits ?? []), ...(notes?.additionalCredits ?? [])];
  const { album, playlist, year, service, quality } = track.playbackContext ?? {};
  const duration = track.progress?.duration;
  const milestones = [
    ...(notes?.dates ?? []),
    ...(notes?.year ? [{ role: 'First released', begin: notes.released ?? notes.year, end: undefined }] : []),
  ].sort((a, b) => a.begin.localeCompare(b.begin));
  const playback = [service, quality, duration && `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}`]
    .filter(Boolean).join(', ');
  const articles = new Set([notes?.article, ...facts.map(fact => fact.article)].filter(Boolean));
  const sources = [
    'Sonos', archived && 'Cover Art Archive',
    (notes?.year || notes?.dates?.length || credits.length || (credit && !notes?.article)) && 'MusicBrainz',
    articles.size && 'Gemini', ...Array.from(articles, title => `Wikipedia “${title}”`),
  ].filter(Boolean);

  return <div className="sleeve-story">
    <div className="sleeve-feature" data-zoom={zoom}>
      {children}
      <div className="sleeve-recording">
        {loadingCredits && <Skeleton label="Loading recording credits" />}
        {lead && <p className="sleeve-lead">{lead}</p>}
        <dl>
          {album && (!track.title || album === track.title) && year && <div><dt>Album year</dt><dd>{year}</dd></div>}
          {playlist && playlist !== album && <div><dt>Playlist</dt><dd>{playlist}</dd></div>}
          {playback && <div><dt>Playback</dt><dd>{playback}</dd></div>}
          {!!credits.length && <div><dt>Recording credits</dt><dd>{credits.join(', ')}</dd></div>}
        </dl>
      </div>
    </div>
    {!!milestones.length && <ol className="sleeve-timeline" aria-label="Recording timeline">
      {milestones.map(({ role, begin, end }) => <li key={role + begin + end}>
        <span>{role}</span>
        <strong>{printedDate(begin)}{end && ` – ${printedDate(end)}`}</strong>
      </li>)}
    </ol>}
    {!!facts.length && <div className="sleeve-columns">
      {(['Behind the music', 'Artist', 'Charts'] as const).map(topic => {
        const items = facts.filter(fact => fact.topic === topic);
        if (!items.length) return null;
        return <section key={topic}>
          <h3>{storyTitles[topic]}</h3>
          {items.map(fact => <div className="sleeve-fact" key={fact.text}>
            <StoryMark fact={fact} /><p>{fact.text}</p>
          </div>)}
        </section>;
      })}
    </div>}
    {notes?.moreAvailable && <Skeleton label="Loading liner notes" />}
    <footer>
      <div><strong>Sources</strong> {sources.join(', ')}</div>
      <div role="status">
        {!!notes?.lookups?.length && <strong>Last lookup</strong>}
        {notes?.lookups?.map(({ source, at, outcome, cached }) => <div key={source}>
          {source} · {outcome} · <time dateTime={new Date(at).toISOString()}>
            {new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' })}
          </time>{cached && ' · Cached'}
        </div>)}
        {notes?.retrying && <div>Retrying in 15 seconds…</div>}
        {!loadingCredits && !notes?.lookups?.length && <div>No external lookup available for this track.</div>}
      </div>
    </footer>
  </div>;
}
