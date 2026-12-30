import { Skeleton } from '../../ui/Skeleton';
import { AudioLines, ChevronDown, ChevronLeft, ChevronRight, Disc3, Shuffle } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { sonosQueuePageSize, type RecordingNotes, type SonosControls, type SonosState, type SonosQueue as Queue } from './types';
import { LinerNotes } from './LinerNotes';

const defaultPreviewSize = 5;
const maxPreviewSize = 10;

export function SonosQueue({ connecting, target, trackKey, track, notes, onDetails, pending, send }: Pick<SonosControls, 'pending' | 'send'> & {
  connecting?: boolean;
  notes?: RecordingNotes;
  onDetails?: () => void;
  track?: Extract<SonosState, { status: 'ready' }>;
  target?: string;
  trackKey?: string;
}) {
  const [requestedExpanded, setRequestedExpanded] = useState(false);
  const [page, setPage] = useState<number>();
  const [snapshot, setSnapshot] = useState<{ request: string; queue: Queue; target: string; trackKey?: string }>();
  const bodyId = useId();
  const list = useRef<HTMLOListElement>(null);
  const active = useWallPageActive();
  const [previewSize, setPreviewSize] = useState(defaultPreviewSize);
  // Nearby results include the previous and current tracks.
  const count = requestedExpanded ? sonosQueuePageSize : maxPreviewSize + 2;
  const request = requestedExpanded ? String(page ?? 'current') : 'nearby';
  // Swap layouts once, when the new rows arrive. Keep the previous list mounted
  // during a toggle, but never carry it across rooms, tracks or page navigation.
  const wasExpanded = snapshot?.request !== 'nearby';
  const switching = snapshot?.queue.status === 'ready' && snapshot.target === target
    && snapshot.trackKey === trackKey && wasExpanded !== requestedExpanded;
  const expanded = switching ? wasExpanded : requestedExpanded;
  const queue = snapshot?.request === request || switching ? snapshot.queue : undefined;
  const ready = snapshot?.queue.status === 'ready' ? snapshot.queue : undefined;
  const current = ready?.current && ready.current <= ready.total ? ready.current : undefined;
  const start = page ?? (current ? Math.floor((current - 1) / sonosQueuePageSize) * sonosQueuePageSize : 0);
  const loaded = queue?.status === 'ready' ? queue : undefined;
  const expandedTracks = Math.max(1, loaded?.tracks.length ?? count);
  // Sonos exposes queue order, not the order in which shuffle will play it.
  const items = loaded?.tracks ?? [];
  const upcoming = items.filter(({ number }) => loaded?.shuffle || current === undefined || number > current);
  const tracks = expanded ? items : upcoming.slice(0, previewSize);
  const previewRows = loaded ? Math.max(1, Math.min(defaultPreviewSize, upcoming.length)) : defaultPreviewSize;
  const showNotes = track && (track.title || track.artist || track.playbackContext?.album || track.playbackContext?.playlist);

  useEffect(() => {
    if (!active || !target || pending) return;
    const room = target;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      let queue: Queue = { status: 'unavailable' };
      try {
        const query = new URLSearchParams({ queue: request, count: String(count), target: room });
        const response = await fetch(`/api/sonos?${query}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (response.ok) queue = await response.json() as Queue;
      } catch { /* Try again on the next refresh. */ }
      if (controller.signal.aborted) return;
      if (request !== 'nearby' && queue.status === 'ready' && page !== undefined && page >= queue.total && page > 0) {
        setPage(Math.floor(Math.max(0, queue.total - 1) / count) * count);
        return;
      }
      setSnapshot({ request, queue, target: room, trackKey });
      timer = setTimeout(load, 15_000);
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, count, page, pending, request, target, trackKey]);

  const previewVisible = !expanded && tracks.length > 0;
  useLayoutEffect(() => {
    if (!active || !previewVisible || typeof ResizeObserver === 'undefined') return;
    const rows = list.current;
    const body = rows?.closest('.sonos-queue-body');
    const row = rows?.firstElementChild;
    if (!body || !row) return;
    const observer = new ResizeObserver(() => {
      const gap = parseFloat(getComputedStyle(rows).rowGap);
      const step = row.getBoundingClientRect().height + gap;
      if (!step) return;
      const capacity = Math.floor((body.getBoundingClientRect().height + gap + 0.1) / step);
      setPreviewSize(Math.max(1, Math.min(maxPreviewSize, capacity)));
    });
    observer.observe(body);
    observer.observe(row);
    return () => observer.disconnect();
  }, [active, previewVisible, tracks[0]?.key]);

  const showingCurrentPage = expanded && page === undefined && !!loaded;
  useLayoutEffect(() => {
    if (!active || !showingCurrentPage || !current) return;
    const container = list.current;
    const selected = container?.querySelector('[aria-current="true"]');
    if (!container || !selected) return;
    const bounds = container.getBoundingClientRect();
    const row = selected.getBoundingClientRect();
    if (row.top < bounds.top) container.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) container.scrollTop += row.bottom - bounds.bottom;
  }, [active, showingCurrentPage, current]);

  const showQueue = (connecting || snapshot || target) && snapshot?.queue.status !== 'unsupported'
    && !(showNotes && ready?.total === 0);
  if (!showQueue && !showNotes) return null;

  return <div className="sonos-program">
    {showQueue && <Panel as="section" className="sonos-queue" aria-label="Sonos queue" data-expanded={expanded}>
      <header>
        <div className="sonos-queue-heading">
          <h2>{expanded || !current || ready?.shuffle ? 'Queue' : 'Up next'}</h2>
          {!target && ready && <p>Waiting for Sonos</p>}
          {ready && ready.total > 0 && <p>{current === undefined ? `${ready.total} tracks` : `Track ${current} of ${ready.total}`}</p>}
        </div>
        <div className="sonos-queue-actions">
          {ready?.shuffle !== undefined && <Button variant="quiet" shape="circle" aria-label="Shuffle" title="Shuffle"
            aria-pressed={ready.shuffle} disabled={pending || !target}
            onClick={() => void send({ shuffle: !ready.shuffle })}><Shuffle size={20} aria-hidden="true" /></Button>}
          {((ready && ready.total > 0) || expanded) && <Button variant="quiet" aria-expanded={expanded} aria-controls={bodyId} aria-busy={switching}
            onClick={() => { if (!requestedExpanded && !switching) setPage(undefined); setRequestedExpanded(!requestedExpanded); }}>
            {switching ? 'Cancel' : expanded ? 'Collapse' : 'View queue'} <ChevronDown size={18} aria-hidden="true" />
          </Button>}
        </div>
      </header>
      <div className="sonos-queue-body" id={bodyId} style={{
        '--queue-rows': expanded ? expandedTracks : previewRows,
      } as CSSProperties}>
        {expanded && ready && (ready.total > sonosQueuePageSize || page !== undefined) && <div className="sonos-queue-pages">
          {page !== undefined && <Button variant="quiet" disabled={switching} onClick={() => setPage(undefined)}>Show current track</Button>}
          <Button shape="circle" aria-label="Previous queue page" disabled={switching || start === 0 || pending || !loaded}
            onClick={() => setPage(start - sonosQueuePageSize)}><ChevronLeft aria-hidden="true" /></Button>
          <Button shape="circle" aria-label="Next queue page" disabled={switching || start + sonosQueuePageSize >= ready.total || pending || !loaded}
            onClick={() => setPage(start + sonosQueuePageSize)}><ChevronRight aria-hidden="true" /></Button>
        </div>}
        <div className="sonos-queue-tracks">
          {tracks.length > 0 ? <ol ref={list} className="sonos-queue-list" start={tracks[0].number}>
            {tracks.map(({ number, key, title, artist, artwork }) => <li key={key}>
              <Button disabled={switching || pending || !target} aria-current={current === number ? 'true' : undefined}
                onClick={() => { setPage(undefined); void send({ queueTrack: number, queueKey: key }); }}>
                {expanded && <span className="sonos-queue-index">
                  {number === current ? <AudioLines aria-label="Now playing" /> : number}
                </span>}
                <span className="sonos-queue-artwork" aria-hidden="true">
                  <Disc3 size={18} />
                  {artwork && <img key={artwork} src={artwork} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
                    onError={(event) => { event.currentTarget.hidden = true; }} />}
                </span>
                <span className="sonos-queue-track">
                  <span title={title}>{title}</span>
                  {artist && <small title={artist}>{artist}</small>}
                </span>
              </Button>
            </li>)}
          </ol> : (connecting || target) && !queue ? <Skeleton label="Loading queue" /> : <p className="sonos-queue-status" role="status">{!target ? 'Queue will appear when Sonos connects.'
            : queue?.status === 'unavailable' ? 'Queue unavailable.' : current ? 'End of queue.' : 'The queue is empty.'}</p>}
        </div>
      </div>
    </Panel>}
    {showNotes ? <LinerNotes onDetails={onDetails} track={track} notes={notes} />
      : connecting && !track && <Panel className="sonos-notes"><Skeleton label="Loading liner notes" /></Panel>}
  </div>;
}
