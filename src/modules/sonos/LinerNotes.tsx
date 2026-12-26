import { ArrowUpRight } from 'lucide-react';
import { StoryMark, storyTitles } from './StoryMark';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { recordingCredit } from './useRecordingNotes';
import type { RecordingNotes, SonosState } from './types';

type Props = { track: Extract<SonosState, { status: 'ready' }>; notes?: RecordingNotes };

export function LinerNotes({ track, notes, onDetails }: Props & { onDetails?: () => void }) {
  const credit = recordingCredit(notes);
  const facts = notes?.facts ?? [];
  const intro = credit && !facts.some(item => item.text === credit);
  const count = facts.length + Number(!!intro);
  const index = count ? Math.floor((track.progress?.elapsed ?? 0) / 18) % count : 0;
  const fact = facts[index - Number(!!intro)];
  const { album, playlist, quality, service, year } = track.playbackContext ?? {};
  const details = [track.artist, album && year, playlist && playlist !== album && `Playlist · ${playlist}`]
    .filter(Boolean).join(' · ');
  const hasCredits = credit || notes?.credits?.length;
  const attribution = [
    notes?.year && hasCredits && `First released in ${notes.year}`,
    fact && notes?.excerpt ? 'Wikipedia excerpt' : (fact || notes?.article) && 'Gemini · Wikipedia',
  ].filter(Boolean).join(', ') || [service, quality].filter(Boolean).join(', ');
  return <Panel as="article" className="sonos-notes" aria-label="Liner notes">
    <h2>Liner notes {onDetails && <ArrowUpRight aria-hidden="true" />}</h2>
    {onDetails && <Button variant="quiet" className="ui-module-trigger" aria-haspopup="dialog"
      aria-label="Open album and song details" onClick={onDetails} />}
    <div className="sonos-story">
      <span className="notes-vinyl" aria-hidden="true" />
      <div><p>{album || track.title}</p>
        {details && <small>{details}</small>}</div>
    </div>
    {fact ? <div className="sonos-story sonos-story-slide" key={fact.text}>
      <StoryMark fact={fact} />
      <div><small>{storyTitles[fact.topic]} · {index + 1} / {count}</small>
        <p className="sonos-credit">{fact.text}</p></div>
    </div> : credit && <p className="sonos-credit">{credit}</p>}
    {!!notes?.credits?.length && <ul>{notes.credits.map(line => <li key={line}>{line}</li>)}</ul>}
    {!hasCredits && notes?.year && <p className="sonos-credit">{track.title} was first released in {notes.year}.</p>}
    {attribution && <small title={fact?.article ?? notes?.article}>{attribution}</small>}
  </Panel>;
}
