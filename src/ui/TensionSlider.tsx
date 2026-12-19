import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import './tension-slider.css';

type Guide = { x: number; y: number; thumbX: number; thumbY: number; closing?: boolean };
function labelPosition({ thumbX, thumbY }: Guide, vertical: boolean) {
  const x = vertical ? thumbX + (thumbX < 108 ? 62 : -62) : thumbX;
  const y = vertical ? thumbY : thumbY + (thumbY < 64 ? 42 : -42);
  return `translate(${Math.max(44, Math.min(window.innerWidth - 44, x))} ${Math.max(22, Math.min(window.innerHeight - 22, y))})`;
}

type Drag = {
  id: number;
  bounds: DOMRect;
  start: number;
  position: number;
  level: number;
  preview: number;
  sweep: number;
  length: number;
  crossLength: number;
  edge?: { target: number; anchor: number };
};

// Pull across the track only after reaching an edge. A diagonal swipe toward
// the edge must not turn an ordinary adjustment into a jump to maximum.
function dragLevel(drag: Drag, position: number, cross: number) {
  const delta = (position - drag.position) * 100 / drag.sweep;
  drag.level = Math.max(0, Math.min(100, drag.level + delta));
  drag.position = position;
  const distance = Math.min(position, drag.length - position);
  const target = position > drag.length / 2 ? 100 : 0;
  const towardEdge = target ? position - drag.start : drag.start - position;
  if (distance > 80 || towardEdge < 4) drag.edge = undefined;
  else if (distance <= 48 && drag.edge?.target !== target) drag.edge = { target, anchor: cross };
  if (!drag.edge) return drag.level;

  const stretch = Math.max(0, Math.abs(cross - drag.edge.anchor) - 24);
  const travel = Math.min(380, drag.crossLength * .4);
  const tension = Math.min(1, stretch / travel) ** 2;
  const proximity = Math.min(1, (80 - distance) / 32);
  return drag.level + (target - drag.level) * tension * proximity;
}

type Props = {
  label: string;
  value: number;
  disabled?: boolean;
  orientation?: 'horizontal' | 'vertical';
  contrast?: boolean;
  showValue?: boolean;
  onPreview: (value: number | undefined) => void;
  onCommit: (value: number) => void;
};

export function TensionSlider({ label, value, disabled, orientation = 'horizontal', contrast, showValue, onPreview, onCommit }: Props) {
  const vertical = orientation === 'vertical';
  const slider = useRef<HTMLInputElement>(null);
  const drag = useRef<Drag | null>(null);
  const [guide, setGuide] = useState<Guide>();
  const dragging = !!guide && !guide.closing;

  useEffect(() => {
    const input = slider.current;
    if (!input) return;
    // Keyboard and assistive technology still use the native range control.
    const change = () => { if (!drag.current) onCommit(input.valueAsNumber); };
    input.addEventListener('change', change);
    return () => input.removeEventListener('change', change);
  }, [onCommit]);

  useEffect(() => {
    if (!guide?.closing) return;
    const timeout = window.setTimeout(() => setGuide(undefined), 180);
    return () => window.clearTimeout(timeout);
  }, [guide]);

  function startDrag(event: PointerEvent<HTMLInputElement>) {
    event.preventDefault();
    if (!event.isPrimary || event.button !== 0 || drag.current || disabled) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const length = vertical ? window.innerHeight : window.innerWidth;
    const crossLength = vertical ? window.innerWidth : window.innerHeight;
    const start = vertical ? length - event.clientY : event.clientX;
    const ratio = Math.min(1, (vertical ? bounds.height : bounds.width) / length);
    const sweep = length + 1200 * (1 - ratio);
    drag.current = { id: event.pointerId, bounds, start, position: start, level: value, preview: value, sweep, length, crossLength };
    event.currentTarget.setPointerCapture(event.pointerId);
    moveDrag(event);
  }

  function moveDrag(event: PointerEvent<HTMLInputElement>) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    const { clientX: x, clientY: y } = event;
    const { bounds, length } = active;
    const next = Math.round(dragLevel(active, vertical ? length - y : x, vertical ? x : y));
    active.preview = next;
    onPreview(next);
    // The native thumb's center is inset by half its diameter at each end.
    const radius = 8.5;
    setGuide({
      x, y,
      thumbX: vertical ? bounds.left + bounds.width / 2 : bounds.left + radius + (bounds.width - 2 * radius) * next / 100,
      thumbY: vertical ? bounds.bottom - radius - (bounds.height - 2 * radius) * next / 100 : bounds.top + bounds.height / 2,
    });
  }

  function finishDrag(event: PointerEvent<HTMLInputElement>, apply: boolean) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    drag.current = null;
    setGuide((current) => current && { ...current, closing: true });
    if (apply && !disabled) onCommit(active.preview);
    else onPreview(undefined);
  }

  return <>
    <input ref={slider} type="range" className="tension-slider" min={0} max={100} value={value} disabled={disabled}
      aria-orientation={orientation} aria-label={label} aria-valuetext={`${value}%`} data-dragging={dragging}
      style={{ '--slider-progress': `${value}%` } as CSSProperties}
      onInput={(event) => { if (!drag.current) onPreview(event.currentTarget.valueAsNumber); }}
      onPointerDown={startDrag} onPointerMove={moveDrag}
      onPointerUp={(event) => finishDrag(event, true)}
      onPointerCancel={(event) => finishDrag(event, false)}
      onLostPointerCapture={(event) => finishDrag(event, false)} />
    {guide && createPortal(
      <svg className="tension-guide" aria-hidden="true" data-contrast={!!contrast} data-closing={!!guide.closing}>
        <line x1={guide.thumbX} y1={guide.thumbY} x2={guide.x} y2={guide.y} pathLength="1" />
        <circle cx={guide.x} cy={guide.y} r="30" />
        {showValue && dragging && <g transform={labelPosition(guide, vertical)}>
          <rect x="-40" y="-18" width="80" height="36" rx="18" />
          <text textAnchor="middle" dy=".35em">{value}%</text>
        </g>}
      </svg>,
      document.body,
    )}
  </>;
}
