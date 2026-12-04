import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { sonosQueuePageSize, type SonosControls, type SonosQueue as Queue } from './types';

export function SonosQueue({ target, trackKey, pending, send }: Pick<SonosControls, 'pending' | 'send'> & {
  target: string;
  trackKey?: string;
}) {
  const [start, setStart] = useState(0);
  const [snapshot, setSnapshot] = useState<{ start: number; queue: Queue }>();
  const queue = snapshot?.start === start ? snapshot.queue : undefined;

  useEffect(() => {
    if (pending) return;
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
      if (queue.status === 'ready' && start > 0 && start >= queue.total) {
        setStart(Math.floor(Math.max(0, queue.total - 1) / sonosQueuePageSize) * sonosQueuePageSize);
        return;
      }
      setSnapshot({ start, queue });
      timer = setTimeout(load, 15_000);
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [pending, start, target, trackKey]);

  return <Panel as="section" className="sonos-queue" aria-label="Sonos queue">
    <header>
      <h2>Queue</h2>
      {queue?.status === 'ready' && (start > 0 || queue.total > sonosQueuePageSize) && <div className="sonos-queue-pages">
        <Button shape="circle" aria-label="Previous queue page" disabled={start === 0 || pending}
          onClick={() => setStart(start - sonosQueuePageSize)}><ChevronLeft aria-hidden="true" /></Button>
        <Button shape="circle" aria-label="Next queue page" disabled={start + sonosQueuePageSize >= queue.total || pending}
          onClick={() => setStart(start + sonosQueuePageSize)}><ChevronRight aria-hidden="true" /></Button>
      </div>}
    </header>
    {queue?.status === 'ready' && queue.tracks.length > 0 ? <ol className="sonos-queue-list" start={start + 1}>
      {queue.tracks.map(({ number, key, title, artist }) => <li key={key}>
        <Button disabled={pending} aria-current={queue.current === number ? 'true' : undefined}
          onClick={() => void send({ queueTrack: number, queueKey: key })}>
          <span>{number}</span><span>{title}{artist && <small>{artist}</small>}</span><Play size={16} aria-hidden="true" />
        </Button>
      </li>)}
    </ol> : <p role="status">{!queue ? 'Loading queue…' : queue.status === 'unsupported' ? 'This source has no selectable Sonos queue.'
      : queue.status === 'unavailable' ? 'Queue unavailable.' : 'The queue is empty.'}</p>}
  </Panel>;
}
