import { Disc3, FlipHorizontal2, ZoomIn, ZoomOut } from 'lucide-react';
import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import { Skeleton } from '../../ui/Skeleton';
import { Button, DialogCloseButton } from '../../ui/Controls';
import { DialogPanel } from '../../ui/Panel';
import { useSleeveArt, type useSleeve } from './useSleeve';
import { useRecordingNotes } from './useRecordingNotes';
import { RecordingBooklet } from './RecordingBooklet';
import type { SonosState } from './types';
import { sleeveWear } from './sleeveWear';
import './sleeve.css';

type Jacket = ReturnType<typeof useSleeve>;

export function Sleeve({ sleeve }: { sleeve: Jacket }) {
  const active = useWallPageActive();
  const button = useRef<HTMLButtonElement>(null);
  const [shown, setShown] = useState<Jacket | undefined>(sleeve);
  const leaving = active && !!shown && shown.key !== sleeve.key;

  // Keep only the departing jacket mounted. Rapid skips replace the destination.
  useLayoutEffect(() => {
    if (!leaving) return;
    const exit = button.current?.getAnimations?.().find(animation =>
      'animationName' in animation && animation.animationName === 'sleeve-depart');
    if (!exit) {
      setShown(undefined);
      return;
    }
    let canceled = false;
    const finish = () => { if (!canceled) setShown(undefined); };
    void exit.finished.then(finish, finish);
    return () => { canceled = true; };
  }, [leaving]);

  if (!leaving && (shown?.key !== sleeve.key || shown?.art !== sleeve.art || shown?.fallback !== sleeve.fallback)) {
    setShown(sleeve);
  }
  const current = leaving ? shown : sleeve;
  return <JacketView key={current.key} sleeve={current} button={button} leaving={leaving} />;
}

function JacketView({ sleeve, button, leaving }: {
  sleeve: Jacket; button: Ref<HTMLButtonElement>; leaving: boolean;
}) {
  const { key: identity = '', album, art, fallback } = sleeve;
  const wear = useMemo(() => sleeveWear(identity), [identity]);
  const [failed, setFailed] = useState<string[]>([]);
  const front = [art?.front, fallback].find(url => url && !failed.includes(url));
  if (!album || !front) return null;
  const fail = (url: string) => setFailed(current => [...current, url]);
  return <button ref={button} type="button" className="sonos-sleeve" disabled={leaving} data-leaving={leaving}
    style={{ rotate: `${wear.angle}deg` }}
    aria-label={`Pick up sleeve for ${album}`} aria-haspopup="dialog"
    onClick={sleeve.show}>
    <img src={front} alt="" draggable={false} referrerPolicy="no-referrer" onError={() => fail(front)} />
    <svg viewBox="0 0 1000 1000" aria-hidden="true" fill="none">
      {wear.edges.map(({ chips, creases }, side) => <g key={side} transform={`rotate(${side * 90} 500 500)`}>
        <path d={creases} stroke="#241608" strokeOpacity=".22" strokeWidth="2.6" transform="translate(1.6 0)" />
        <path d={creases} stroke="#fff4d9" strokeOpacity=".44" strokeWidth="1.6" />
        <path d={chips} fill="#e9d8b8" fillOpacity=".78" />
      </g>)}
    </svg>
  </button>;
}

export function SleeveDetails({ sleeve, track }: {
  sleeve: Jacket; track: Extract<SonosState, { status: 'ready' }>;
}) {
  const { album, fallback, details } = sleeve;
  const [open, setOpen] = useState(false);
  // Hidden desk sleeves only need archive access while the reader is open.
  const onDemand = useSleeveArt(sleeve.key, !sleeve.showSleeves && open ? track : undefined);
  const { art, searching } = sleeve.showSleeves ? sleeve : onDemand;
  const extra = useRecordingNotes(open && sleeve.notes?.moreAvailable ? track : undefined, true);
  const notes = extra ? { ...sleeve.notes, ...extra, moreAvailable: false } : sleeve.notes;
  const { year, playlist } = track.playbackContext ?? {};
  const title = track.title || album || playlist || track.artist;
  const [failed, setFailed] = useState<string[]>([]);
  const fail = (url: string) => setFailed(current => [...current, url]);
  const [reverse, setReverse] = useState(false);
  const [zoom, setZoom] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | undefined>(undefined);
  const front = [art?.front, fallback].find(url => url && !failed.includes(url));
  const back = art?.back && front === art.front && !failed.includes(art.back) ? art.back : undefined;
  const flipped = reverse && !!back;
  // Present the prepared dialog directly in the activation event. Toggling it
  // only updates this reader, leaving the player, queue and favorites alone.
  useImperativeHandle(details, () => ({
    show() {
      dialog.current?.showModal();
      setOpen(true);
    },
  }), []);
  useLayoutEffect(() => {
    const view = viewport.current;
    if (view && zoom) {
      view.scrollLeft = (view.scrollWidth - view.clientWidth) / 2;
      view.scrollTop = (view.scrollHeight - view.clientHeight) / 2;
    }
  }, [zoom]);
  function close() {
    dialog.current?.close();
    setOpen(false);
    setZoom(false);
    setReverse(false);
    const paper = dialog.current?.querySelector('.sleeve-paper');
    if (paper) paper.scrollTop = 0;
  }
  return <DialogPanel ref={dialog} className="sleeve-view" aria-label={album || title}
    data-maximized="true" data-wall-swipe="local" onCancel={close}>
    <article className="sleeve-paper" aria-label="Recording details">
      <header>
        <span><Disc3 aria-hidden="true" /> Liner Notes</span>
        <form method="dialog" onSubmit={event => { event.preventDefault(); close(); }}>
          <DialogCloseButton />
        </form>
      </header>
      <div className="sleeve-headline">
        {track.artist && <p>{track.artist}</p>}
        <h2>{title}</h2>
        {album && album !== title && <p><em>{album}</em>{year && `, ${year}`}</p>}
      </div>
      <RecordingBooklet track={track} notes={notes} archived={!!front && front === art?.front} zoom={zoom && !!front}>
        {!front && searching && <div className="sleeve-artwork">
          <Skeleton label="Loading album artwork" rows={1} />
        </div>}
        {front && <div className="sleeve-artwork">
          <div className="sleeve-viewport" data-wall-swipe="local" ref={viewport} data-zoom={zoom} tabIndex={zoom ? 0 : -1}
            aria-label="Album artwork" role="region"
            onPointerDown={event => {
              if (!zoom || !event.isPrimary || event.button !== 0) return;
              const view = event.currentTarget;
              view.setPointerCapture(event.pointerId);
              drag.current = { x: event.clientX + view.scrollLeft, y: event.clientY + view.scrollTop };
            }}
            onLostPointerCapture={() => { drag.current = undefined; }}
            onPointerMove={event => {
              if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
              event.currentTarget.scrollLeft = drag.current.x - event.clientX;
              event.currentTarget.scrollTop = drag.current.y - event.clientY;
            }}>
            <div className="sleeve-faces" data-back={flipped}>
              <img decoding="async" src={front} alt={`Front cover of ${album || title}`} aria-hidden={flipped} onError={() => fail(front)} draggable={false} referrerPolicy="no-referrer" />
              {open && back && <img decoding="async" fetchPriority="low" src={back} alt={`Back cover of ${album || title}`} aria-hidden={!flipped} draggable={false} onError={() => fail(back)} />}
            </div>
          </div>
          <div className="sleeve-tools">
            {back && <Button onClick={() => { setZoom(false); setReverse(!flipped); }}>
              <FlipHorizontal2 aria-hidden="true" />{flipped ? 'Show front' : 'Show back'}
            </Button>}
            <Button onClick={() => setZoom(!zoom)}>
              {zoom ? <ZoomOut aria-hidden="true" /> : <ZoomIn aria-hidden="true" />}{zoom ? 'Fit' : 'Zoom in'}
            </Button>
          </div>
          <div className="sleeve-caption" role="status">
            {[front === art?.front && art?.format, !back && (searching ? 'Looking for a back cover…' : 'Back cover unavailable')].filter(Boolean).join(', ')}
          </div>
        </div>}
      </RecordingBooklet>
    </article>
  </DialogPanel>;
}
