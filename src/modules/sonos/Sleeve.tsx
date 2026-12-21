import { FlipHorizontal2, ZoomIn, ZoomOut } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { useWallPageActive } from '../../lib/wallPageActivity';
import { Button } from '../../ui/Controls';
import { DialogPanel } from '../../ui/Panel';
import type { useSleeve } from './useSleeve';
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
  const active = useWallPageActive();
  const [failed, setFailed] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [reverse, setReverse] = useState(false);
  const [zoom, setZoom] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | undefined>(undefined);
  const front = [art?.front, fallback].find(url => url && !failed.includes(url));
  const back = art?.back && front === art.front && !failed.includes(art.back) ? art.back : undefined;
  const flipped = reverse && !!back;
  useLayoutEffect(() => {
    if (open && active && front && !leaving) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open, active, front, leaving]);
  useLayoutEffect(() => {
    const view = viewport.current;
    if (view && zoom) {
      view.scrollLeft = (view.scrollWidth - view.clientWidth) / 2;
      view.scrollTop = (view.scrollHeight - view.clientHeight) / 2;
    }
  }, [zoom]);
  if (!album || !front) return null;
  const fail = (url: string) => setFailed(current => [...current, url]);
  return <>
    <button ref={button} type="button" className="sonos-sleeve" disabled={leaving} data-leaving={leaving} style={{ rotate: `${wear.angle}deg` }}
      aria-label={`Pick up sleeve for ${album}`} aria-haspopup="dialog"
      onClick={() => setOpen(true)}>
      <img src={front} alt="" draggable={false} referrerPolicy="no-referrer" onError={() => fail(front)} />
      <svg viewBox="0 0 1000 1000" aria-hidden="true" fill="none">
        {wear.edges.map(({ chips, creases }, side) => <g key={side} transform={`rotate(${side * 90} 500 500)`}>
          <path d={creases} stroke="#241608" strokeOpacity=".22" strokeWidth="2.6" transform="translate(1.6 0)" />
          <path d={creases} stroke="#fff4d9" strokeOpacity=".44" strokeWidth="1.6" />
          <path d={chips} fill="#e9d8b8" fillOpacity=".78" />
        </g>)}
      </svg>
    </button>
    {open && createPortal(<DialogPanel ref={dialog} className="sleeve-view" aria-label={album} data-maximized="true"
      onClose={() => { setOpen(false); setReverse(false); setZoom(false); }}>
      <header><strong>{album}</strong><Button onClick={() => dialog.current?.close()}>Put back</Button></header>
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
          <img src={front} alt={`Front cover of ${album}`} aria-hidden={flipped} draggable={false} referrerPolicy="no-referrer" />
          {back && <img src={back} alt={`Back cover of ${album}`} aria-hidden={!flipped} draggable={false} onError={() => fail(back)} />}
        </div>
      </div>
      <footer>
        {back && <Button onClick={() => { setZoom(false); setReverse(!flipped); }}>
          <FlipHorizontal2 aria-hidden="true" />{flipped ? 'Show front' : 'Show back'}
        </Button>}
        <Button onClick={() => setZoom(!zoom)}>
          {zoom ? <ZoomOut aria-hidden="true" /> : <ZoomIn aria-hidden="true" />}{zoom ? 'Fit' : 'Zoom in'}
        </Button>
      </footer>
    </DialogPanel>, document.body)}
  </>;
}
