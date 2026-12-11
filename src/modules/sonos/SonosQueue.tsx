import { ChevronLeft, ChevronRight, Disc3, Play } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { sonosQueuePageSize, type SonosControls, type SonosQueue as Queue } from './types';

export function SonosQueue({ target, trackKey, pending, send }: Pick<SonosControls, 'pending' | 'send'> & {
  target: string;
  trackKey?: string;
}) {
  const [anchor, setAnchor] = useState(0);
  const [pageSize, setPageSize] = useState<number>();
  const count = pageSize ?? sonosQueuePageSize;
  const start = Math.floor(anchor / count) * count;
  const [following, setFollowing] = useState(true);
  const [snapshot, setSnapshot] = useState<{ start: number; count: number; queue: Queue }>();
  const queue = snapshot?.start === start && snapshot.count === count ? snapshot.queue : undefined;
  const ready = snapshot?.queue.status === 'ready' ? snapshot.queue : undefined;
  const tracks = queue?.status === 'ready' ? queue.tracks : [];
  const listRef = useRef<HTMLOListElement>(null);
  const rowSizer = useRef<HTMLSpanElement>(null);
  const current = ready?.current;
  const active = useWallPageActive();

  useLayoutEffect(() => {
    const list = listRef.current;
    const row = rowSizer.current;
    if (!active || !list || !row) return;
    const measure = () => {
      const styles = getComputedStyle(list);
      if (styles.getPropertyValue('--sonos-queue-fit').trim() !== '1') {
        setPageSize(sonosQueuePageSize);
        return;
      }
      const rowHeight = Number.parseFloat(getComputedStyle(row).height);
      const columns = styles.gridTemplateColumns.split(/\s+/).length;
      if (rowHeight > 0) {
        const rows = Math.max(1, Math.floor(Number.parseFloat(styles.height) / rowHeight));
        setPageSize(Math.min(sonosQueuePageSize, rows * columns));
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    observer.observe(row);
    return () => observer.disconnect();
  }, [active]);

  useEffect(() => {
    if (!active || pending || pageSize === undefined) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      let queue: Queue = { status: 'unavailable' };
      try {
        const query = new URLSearchParams({ queue: String(start), count: String(count), target });
        const response = await fetch(`/api/sonos?${query}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (response.ok) queue = await response.json() as Queue;
      } catch { /* Try again on the next refresh. */ }
      if (controller.signal.aborted) return;
      if (queue.status === 'ready') {
        const track = following && queue.current && queue.current <= queue.total ? queue.current - 1 : undefined;
        const lastTrack = Math.max(0, queue.total - 1);
        setAnchor((previous) => track ?? Math.min(previous, lastTrack));
        if (Math.floor((track ?? Math.min(start, lastTrack)) / count) * count !== start) return;
      }
      setSnapshot({ start, count, queue });
      timer = setTimeout(load, 15_000);
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, count, following, pageSize, pending, start, target, trackKey]);

  useEffect(() => {
    const list = listRef.current;
    const track = list?.querySelector('[aria-current="true"]');
    if (!following || !list || !track || getComputedStyle(list).getPropertyValue('--sonos-queue-fit').trim() === '1') return;
    const bounds = list.getBoundingClientRect();
    const row = track.getBoundingClientRect();
    if (row.top < bounds.top) list.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
  }, [following, queue]);

  function browse(page: number) {
    setFollowing(false);
    setAnchor(page);
  }

  return <Panel as="section" className="sonos-queue" aria-label="Sonos queue">
    <header>
      <h2>Queue</h2>
      <div className="sonos-queue-pages">
        {!following && current !== undefined && <Button variant="quiet" onClick={() => {
          setAnchor(current - 1);
          setFollowing(true);
        }}>Show current track</Button>}
        {ready && (start > 0 || ready.total > count) && <>
          <Button shape="circle" aria-label="Previous queue page" disabled={start === 0 || pending}
            onClick={() => browse(start - count)}><ChevronLeft aria-hidden="true" /></Button>
          <Button shape="circle" aria-label="Next queue page" disabled={start + count >= ready.total || pending}
            onClick={() => browse(start + count)}><ChevronRight aria-hidden="true" /></Button>
        </>}
      </div>
    </header>
    <div className="sonos-queue-body">
      <span className="sonos-queue-row-sizer" ref={rowSizer} aria-hidden="true" />
      <ol className="sonos-queue-list" ref={listRef} start={start + 1} aria-hidden={tracks.length === 0 || undefined}>
        {tracks.map(({ number, key, title, artist, artwork }) => <li key={key}>
          <Button disabled={pending} aria-current={current === number ? 'true' : undefined}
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
      </ol>
      {tracks.length === 0 && <p role="status">{!queue ? 'Loading queue…' : queue.status === 'unsupported' ? 'This source has no selectable Sonos queue.'
        : queue.status === 'unavailable' ? 'Queue unavailable.' : 'The queue is empty.'}</p>}
    </div>
  </Panel>;
}
