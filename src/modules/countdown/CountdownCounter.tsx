import { useEffect, useRef, useState, type PointerEvent } from 'react';

const pixelsPerStep = 24;
const dragThreshold = 14;

export function CountdownCounter({ days, format, onTap }: {
  days: number;
  format: Intl.NumberFormat;
  onTap: () => void;
}) {
  const shown = useRef(days);
  const [preview, setPreview] = useState({ value: days, direction: 'up' });
  const origin = useRef<{
    id: number; x: number; y: number; value: number; axis?: 'vertical' | 'horizontal';
  } | null>(null);
  const reset = useRef<number | undefined>(undefined);
  const suppressTap = useRef(false);
  useEffect(() => () => window.clearTimeout(reset.current), []);

  function flipTo(value: number) {
    const previous = shown.current;
    if (value === previous) return;
    shown.current = value;
    setPreview({ value, direction: value > previous ? 'up' : 'down' });
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (origin.current || event.button !== 0) return;
    suppressTap.current = false;
    origin.current = { id: event.pointerId, x: event.clientX, y: event.clientY, value: shown.current };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const start = origin.current;
    if (!start || start.id !== event.pointerId) return;

    const vertical = event.clientY - start.y;
    const horizontal = event.clientX - start.x;
    if (!start.axis && Math.hypot(vertical, horizontal) >= dragThreshold) {
      suppressTap.current = true;
      start.axis = Math.abs(vertical) > Math.abs(horizontal) ? 'vertical' : 'horizontal';
      start.value = shown.current;
      if (start.axis === 'vertical') window.clearTimeout(reset.current);
    }
    if (start.axis !== 'vertical') return;

    event.stopPropagation();
    const steps = Math.round(-vertical / pixelsPerStep);
    const next = Math.max(0, Math.min(99, start.value + steps));
    flipTo(next);
  }

  function end() {
    const start = origin.current;
    origin.current = null;
    if (start?.axis !== 'vertical' || shown.current === days) return;
    const intervals = Math.abs(shown.current - days) - 1;
    const duration = Math.min(1800, Math.max(120, intervals * 95));
    let step = 0;
    // Invert the cosine ease to find when each whole-number step should land.
    const timeAt = (index: number) => duration * Math.acos(1 - 2 * index / intervals) / Math.PI;
    function stepBack() {
      flipTo(shown.current + Math.sign(days - shown.current));
      if (shown.current === days) return;
      const delay = Math.max(32, Math.round(timeAt(step + 1) - timeAt(step)));
      step += 1;
      reset.current = window.setTimeout(stepBack, delay);
    }
    reset.current = window.setTimeout(stepBack, 1000);
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (origin.current?.id !== event.pointerId) return;
    move(event);
    end();
  }

  return (
    <div className="countdown-days" role="img" aria-label={`${format.format(days)} ${days === 1 ? 'day' : 'days'}`}>
      <div className="countdown-flip-gesture" onPointerDown={start} onPointerMove={move} onPointerUp={finish}
        onPointerCancel={(event) => {
          if (origin.current?.id !== event.pointerId) return;
          suppressTap.current = true;
          end();
        }}
        onLostPointerCapture={(event) => { if (origin.current?.id === event.pointerId) end(); }}
        onClick={() => { if (!suppressTap.current) onTap(); }}>
        <strong key={preview.value} data-flip-direction={preview.direction}>{format.format(preview.value)}</strong>
      </div>
      <span>{preview.value === 1 ? 'day' : 'days'}</span>
    </div>
  );
}
