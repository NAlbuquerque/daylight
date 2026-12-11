import { ChevronLeft, ChevronRight, Disc3, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { sonosQueuePageSize, type SonosControls, type SonosQueue as Queue } from './types';

export function SonosQueue({ target, trackKey, pending, send }: Pick<SonosControls, 'pending' | 'send'> & {
  target: string;
  trackKey?: string;
}) {
  const [start, setStart] = useState(0);
  const [following, setFollowing] = useState(true);
  const [snapshot, setSnapshot] = useState<{ start: number; queue: Queue }>();
  const queue = snapshot?.start === start ? snapshot.queue : undefined;
  const listRef = useRef<HTMLOListElement>(null);
  const current = queue?.status === 'ready' ? queue.current : undefined;
  const active = useWallPageActive();

  useEffect(() => {
    if (!active || pending) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      let queue: Queue = { status: 'unavailable' };
      try {
        const query = new URLSearchParams({ queue: String(start), target });
        const response = await fetch(`/api/sonos?${query}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (response.ok) queue = await response.json() as Queue;
      } catch { /* Try again on the next refresh. */ }
      if (controller.signal.aborted) return;
      if (queue.status === 'ready') {
        const lastPage = Math.floor(Math.max(0, queue.total - 1) / sonosQueuePageSize) * sonosQueuePageSize;
        const page = following && queue.current && queue.current <= queue.total
          ? Math.floor((queue.current - 1) / sonosQueuePageSize) * sonosQueuePageSize
          : Math.min(start, lastPage);
        if (page !== start) {
          setStart(page);
          return;
        }
      }
      setSnapshot({ start, queue });
      timer = setTimeout(load, 15_000);
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, following, pending, start, target, trackKey]);

  useEffect(() => {
    const list = listRef.current;
    const track = list?.querySelector('[aria-current="true"]');
    if (!following || !list || !track) return;
    const bounds = list.getBoundingClientRect();
    const row = track.getBoundingClientRect();
    if (row.top < bounds.top) list.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
  }, [current, following, start]);

  function browse(page: number) {
    setFollowing(false);
    setStart(page);
  }

  return <Panel as="section" className="sonos-queue" aria-label="Sonos queue">
    <header>
      <h2>Queue</h2>
      <div className="sonos-queue-pages">
        {!following && current !== undefined && <Button variant="quiet" onClick={() => setFollowing(true)}>Show current track</Button>}
        {queue?.status === 'ready' && (start > 0 || queue.total > sonosQueuePageSize) && <>
          <Button shape="circle" aria-label="Previous queue page" disabled={start === 0 || pending}
            onClick={() => browse(start - sonosQueuePageSize)}><ChevronLeft aria-hidden="true" /></Button>
          <Button shape="circle" aria-label="Next queue page" disabled={start + sonosQueuePageSize >= queue.total || pending}
            onClick={() => browse(start + sonosQueuePageSize)}><ChevronRight aria-hidden="true" /></Button>
        </>}
      </div>
    </header>
    {queue?.status === 'ready' && queue.tracks.length > 0 ? <ol className="sonos-queue-list" ref={listRef} start={start + 1}>
      {queue.tracks.map(({ number, key, title, artist, artwork }) => <li key={key}>
        <Button disabled={pending} aria-current={queue.current === number ? 'true' : undefined}
          onClick={() => { setFollowing(true); void send({ queueTrack: number, queueKey: key }); }}>
          <span>{number}</span>
          <span className="sonos-queue-artwork" aria-hidden="true">
            <Disc3 size={18} />
            {artwork && <img key={artwork} src={artwork} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
              onError={(event) => { event.currentTarget.hidden = true; }} />}
          </span>
          <span className="sonos-queue-track">
            <span title={title}>{title}</span>
            {artist && <small title={artist}>{artist}</small>}
          </span><Play size={16} aria-hidden="true" />
        </Button>
      </li>)}
    </ol> : <p role="status">{!queue ? 'Loading queue…' : queue.status === 'unsupported' ? 'This source has no selectable Sonos queue.'
      : queue.status === 'unavailable' ? 'Queue unavailable.' : 'The queue is empty.'}</p>}
  </Panel>;
}
