import { Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../ui/Controls';
import type { SonosControls } from './types';

type VolumeGuide = { x: number; y: number; thumbX: number; thumbY: number; closing?: boolean };

function VolumeDragGuide({ guide, room }: { guide: VolumeGuide; room: boolean }) {
  const { x, y, thumbX, thumbY } = guide;
  // The pointer can leave both the slider and its clipped dashboard card.
  return createPortal(
    <svg className="sonos-volume-guide" aria-hidden="true" data-room={room} data-closing={!!guide.closing}>
      <line x1={thumbX} y1={thumbY} x2={x} y2={y} pathLength="1" />
      <circle cx={x} cy={y} r="30" />
    </svg>,
    document.body,
  );
}

export function GroupVolume({ volume, pending, send, muteButton, muted, room }: Pick<SonosControls, 'pending' | 'send'> & {
  volume: number; muteButton?: boolean; muted?: boolean; room?: { id: string; name: string };
}) {
  const roomId = room?.id;
  const slider = useRef<HTMLInputElement>(null);
  const drag = useRef<{ id: number; x: number; level: number; sweep: number; bounds: DOMRect } | null>(null);
  const [draft, setDraft] = useState<number>();
  const [guide, setGuide] = useState<VolumeGuide>();
  const level = draft ?? volume;

  const commit = useCallback((next: number) => {
    if (next === volume) {
      setDraft(undefined);
      return;
    }
    void send(roomId ? { volume: next, room: roomId } : { volume: next }).finally(() => setDraft(undefined));
  }, [roomId, send, volume]);

  useEffect(() => {
    const input = slider.current;
    if (!input) return;
    // Keyboard and assistive technology still use the native range control.
    const commitNative = () => {
      if (!drag.current) commit(input.valueAsNumber);
    };
    input.addEventListener('change', commitNative);
    return () => input.removeEventListener('change', commitNative);
  }, [commit]);

  useEffect(() => {
    if (!guide?.closing) return;
    const timeout = window.setTimeout(() => setGuide(undefined), 180);
    return () => window.clearTimeout(timeout);
  }, [guide]);

  function startDrag(event: PointerEvent<HTMLInputElement>) {
    event.preventDefault();
    if (!event.isPrimary || event.button !== 0 || drag.current || pending) return;
    const input = event.currentTarget;
    const bounds = input.getBoundingClientRect();
    // A screen-wide track maps directly. Shorter tracks need more travel for the same change.
    const viewportWidth = window.innerWidth;
    const widthRatio = Math.min(1, bounds.width / viewportWidth);
    const sweep = viewportWidth + 1200 * (1 - widthRatio);
    drag.current = { id: event.pointerId, x: event.clientX, level, sweep, bounds };
    input.setPointerCapture(event.pointerId);
    moveDrag(event);
  }

  function moveDrag(event: PointerEvent<HTMLInputElement>) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    const { bounds, sweep } = active;
    const delta = (event.clientX - active.x) * 100 / sweep;
    active.level = Math.max(0, Math.min(100, active.level + delta));
    active.x = event.clientX;
    const next = Math.round(active.level);
    setDraft(next);
    // Native range thumbs travel between the two ends inset by half their diameter.
    const radius = 8.5;
    setGuide({
      x: event.clientX, y: event.clientY,
      thumbX: bounds.left + radius + (bounds.width - 2 * radius) * next / 100,
      thumbY: bounds.top + bounds.height / 2,
    });
  }

  function finishDrag(event: PointerEvent<HTMLInputElement>, apply: boolean) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    drag.current = null;
    setGuide((current) => current && { ...current, closing: true });
    if (apply && !pending) commit(Math.round(active.level));
    else setDraft(undefined);
  }

  return (
    <div className="sonos-volume">
      {muteButton && muted !== undefined ? (
        <Button shape="circle" className="sonos-fader-mute" variant="quiet" aria-label="Mute group" aria-pressed={muted}
          disabled={pending} onClick={() => void send({ mute: !muted })}>
          {muted ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
        </Button>
      ) : level === 0 ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
      <input ref={slider} type="range" min={0} max={100} value={level} disabled={pending}
        data-dragging={!!guide && !guide.closing} style={{ '--sonos-volume-progress': `${level}%` } as CSSProperties}
        aria-label={room ? room.name + ' volume' : 'Group volume'} aria-valuetext={`${level}%`}
        onInput={(event) => { if (!drag.current) setDraft(event.currentTarget.valueAsNumber); }}
        onPointerDown={startDrag} onPointerMove={moveDrag}
        onPointerUp={(event) => finishDrag(event, true)}
        onPointerCancel={(event) => drag.current ? finishDrag(event, false) : setDraft(undefined)}
        onLostPointerCapture={(event) => finishDrag(event, false)} />
      {guide && <VolumeDragGuide guide={guide} room={!!room} />}
      <span className="sonos-volume-level" aria-hidden="true">{level}%</span>
    </div>
  );
}
