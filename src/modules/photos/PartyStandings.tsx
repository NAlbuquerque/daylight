import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { awards, photosEndpoint, type PartyPhoto } from '../../domain/photos';
import { Button } from '../../ui/Controls';

type Entry = Pick<PartyPhoto, 'id' | 'number' | 'votes'>;
const pageSize = 3;
const voteLabel = (count: number) => count.toLocaleString() + (count === 1 ? ' vote' : ' votes');
const percent = new Intl.NumberFormat(undefined, { style: 'percent' });

function Category({ photos, award, preview, pause }: { pause: () => void; photos: Entry[]; award: typeof awards[number]; preview: boolean }) {
  const [page, setPage] = useState(0);
  const { entries, total } = useMemo(() => {
    const entries = photos.flatMap(photo => {
      const count = photo.votes?.[award];
      return count ? [{ photo, count, rank: 0 }] : [];
    }).sort((a, b) => b.count - a.count || a.photo.number - b.photo.number);
    let total = 0;
    entries.forEach((entry, index) => {
      total += entry.count;
      const previous = entries[index - 1];
      entry.rank = previous?.count === entry.count ? previous.rank : index + 1;
    });
    return { entries, total };
  }, [photos, award]);
  const pages = Math.ceil(entries.length / pageSize);
  const start = page < pages ? page * pageSize : 0;
  return <section aria-label={award}>
    <div className="award-heading">
      <h2>{award}</h2>
      {pages > 1 && <Button shape="circle" aria-label={'Previous ' + award + ' results'} disabled={!start}
        onClick={() => { pause(); setPage(start / pageSize - 1); }}><ChevronLeft /></Button>}
      <span>{voteLabel(total)}</span>
      {pages > 1 && <Button shape="circle" aria-label={'Next ' + award + ' results'} disabled={start + pageSize >= entries.length}
        onClick={() => { pause(); setPage(start / pageSize + 1); }}><ChevronRight /></Button>}
    </div>
    {total ? <ol>
      {entries.slice(start, start + pageSize).map(({ photo, count, rank }) =>
        <li key={photo.id} value={rank} data-leader={rank === 1}>
          <img src={preview ? photo.id : photosEndpoint + '/' + photo.id} alt={'Photo ' + photo.number} />
          <b aria-label={'Rank ' + rank}>{rank}</b>
          <span className="award-number">#{photo.number}</span>
          <span className="award-score">{voteLabel(count)} · {percent.format(count / total)}</span>
        </li>)}
    </ol> : <p>{photos.length ? 'Waiting for the first vote' : 'Waiting for the first photo'}</p>}
  </section>;
}

const groups = [awards.slice(0, 3), awards.slice(3, 5), awards.slice(5)];

export function PartyStandings({ photos, preview }: { photos: Entry[]; preview: boolean }) {
  const [group, setGroup] = useState(0);
  const [paused, setPaused] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => setGroup(current => (current + 1) % groups.length), 12000);
    return () => clearInterval(timer);
  }, [paused]);
  function change(step: number) {
    setPaused(true);
    setGroup((group + step + groups.length) % groups.length);
  }
  return <>
    <div className="award-controls">
      <Button shape="circle" aria-label="Previous awards" onClick={() => change(-1)}><ChevronLeft /></Button>
      <span>{group + 1} / {groups.length}</span>
      <Button shape="circle" aria-label="Next awards" onClick={() => change(1)}><ChevronRight /></Button>
      <Button onClick={() => setPaused(!paused)}>{paused ? <><Play /> Resume</> : <><Pause /> Pause</>}</Button>
    </div>
    <div className="party-standings" style={{ gridTemplateRows: `repeat(${groups[group].length}, minmax(0, 1fr))` }}>
      {groups[group].map(award => <Category key={award} award={award} photos={photos} preview={preview} pause={() => setPaused(true)} />)}
    </div>
  </>;
}
