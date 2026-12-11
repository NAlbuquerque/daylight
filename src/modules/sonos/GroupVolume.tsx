import { Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Button } from '../../ui/Controls';
import type { SonosControls } from './types';

const touchPixelsPerVolumeStep = 6;

export function GroupVolume({ volume, pending, send, vertical, muted, room }: Pick<SonosControls, 'pending' | 'send'> & {
  volume: number; vertical?: boolean; muted?: boolean; room?: { id: string; name: string };
}) {
  const roomId = room?.id;
  const slider = useRef<HTMLInputElement>(null);
  const drag = useRef<{ id: number; coordinate: number; level: number } | null>(null);
  const [draft, setDraft] = useState<number>();
  const [touchDragging, setTouchDragging] = useState(false);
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
    // Mouse and keyboard changes still use the native range control.
    const commitNative = () => {
      if (!drag.current) commit(input.valueAsNumber);
    };
    input.addEventListener('change', commitNative);
    return () => input.removeEventListener('change', commitNative);
  }, [commit]);

  function coordinate(event: PointerEvent<HTMLInputElement>) {
    return vertical ? -event.clientY : event.clientX;
  }

  function startDrag(event: PointerEvent<HTMLInputElement>) {
    if (event.pointerType !== 'touch' || !event.isPrimary || drag.current) return;
    event.preventDefault();
    drag.current = { id: event.pointerId, coordinate: coordinate(event), level };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLInputElement>) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    const next = coordinate(event);
    active.level = Math.max(0, Math.min(100, active.level + (next - active.coordinate) / touchPixelsPerVolumeStep));
    active.coordinate = next;
    setTouchDragging(true);
    setDraft(Math.round(active.level));
  }

  function finishDrag(event: PointerEvent<HTMLInputElement>, apply: boolean) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    drag.current = null;
    setTouchDragging(false);
    if (apply) commit(Math.round(active.level));
    else setDraft(undefined);
  }

  return (
    <div className="sonos-volume">
      {vertical && muted !== undefined ? (
        <Button shape="circle" className="sonos-fader-mute" variant="quiet" aria-label="Mute group" aria-pressed={muted}
          disabled={pending} onClick={() => void send({ mute: !muted })}>
          {muted ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
        </Button>
      ) : level === 0 ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
      <input ref={slider} type="range" min={0} max={100} value={level} disabled={pending}
        data-dragging={touchDragging} style={{ '--sonos-volume-progress': `${level}%` } as CSSProperties}
        aria-label={room ? room.name + ' volume' : 'Group volume'} aria-orientation={vertical ? 'vertical' : undefined} aria-valuetext={`${level}%`}
        onInput={(event) => { if (!drag.current) setDraft(event.currentTarget.valueAsNumber); }}
        onPointerDown={startDrag} onPointerMove={moveDrag}
        onPointerUp={(event) => finishDrag(event, true)}
        onPointerCancel={(event) => drag.current ? finishDrag(event, false) : setDraft(undefined)}
        onLostPointerCapture={(event) => finishDrag(event, false)} />
      <span className="sonos-volume-level" aria-hidden="true">{level}%</span>
    </div>
  );
}
