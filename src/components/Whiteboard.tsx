import { Check, Eraser, PenLine, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useWallPageActive } from '../lib/wallPageActivity';
import { Button } from '../ui/Controls';
import './whiteboard.css';

const inks = {
  Black: '#222936', Blue: '#1765cf', Green: '#09845e',
  Orange: '#ed8015', Red: '#d9324a', Purple: '#8445ca',
};
type Ink = keyof typeof inks;
type Point = { x: number; y: number };
type Stroke = { ink: Ink | null; points: Point[] };

function paint(ctx: CanvasRenderingContext2D, { ink, points }: Stroke, start = 0) {
  ctx.globalCompositeOperation = ink ? 'source-over' : 'destination-out';
  ctx.strokeStyle = ink ? inks[ink] : '#000';
  ctx.lineWidth = ink ? 6 : 44;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  if (points.length === 1) {
    ctx.fillStyle = ctx.strokeStyle;
    ctx.arc(points[0].x, points[0].y, ctx.lineWidth / 2, 0, 2 * Math.PI);
    ctx.fill();
    return;
  }
  ctx.moveTo(points[start].x, points[start].y);
  for (let i = start + 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.stroke();
}

function point(event: PointerEvent<HTMLCanvasElement>): Point {
  const canvas = event.currentTarget;
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * canvas.width / rect.width,
    y: (event.clientY - rect.top) * canvas.height / rect.height,
  };
}

export function Whiteboard() {
  const active = useWallPageActive();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<{ pointer: number; stroke: Stroke } | null>(null);
  const [ink, setInk] = useState<Ink>('Black');
  const [erasing, setErasing] = useState(false);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [cleared, setCleared] = useState<Stroke[]>([]);

  useEffect(() => {
    if (!active && drawing.current) {
      const { stroke } = drawing.current;
      drawing.current = null;
      setStrokes((previous) => [...previous, stroke]);
      setCleared([]);
    }
  }, [active]);

  function begin(event: PointerEvent<HTMLCanvasElement>) {
    if (!active || !event.isPrimary || event.button !== 0 || drawing.current || (erasing && !strokes.length)) return;
    const board = event.currentTarget;
    // Keep one coordinate space for the drawing even when the display rotates.
    if (!strokes.length && !cleared.length) {
      board.width = board.clientWidth;
      board.height = board.clientHeight;
    }
    board.setPointerCapture(event.pointerId);
    const stroke = { ink: erasing ? null : ink, points: [point(event)] };
    drawing.current = { pointer: event.pointerId, stroke };
    paint(board.getContext('2d')!, stroke);
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const current = drawing.current;
    if (!current || current.pointer !== event.pointerId) return;
    const { points } = current.stroke;
    const next = point(event);
    const last = points[points.length - 1];
    if (next.x === last.x && next.y === last.y) return;
    points.push(next);
    paint(event.currentTarget.getContext('2d')!, current.stroke, points.length - 2);
  }

  function finish(event: PointerEvent<HTMLCanvasElement>) {
    const current = drawing.current;
    if (!current || current.pointer !== event.pointerId) return;
    if (event.type === 'pointerup') move(event);
    drawing.current = null;
    setStrokes([...strokes, current.stroke]);
    setCleared([]);
  }

  function replace(next: Stroke[]) {
    const board = canvas.current!;
    const ctx = board.getContext('2d')!;
    ctx.clearRect(0, 0, board.width, board.height);
    for (const stroke of next) paint(ctx, stroke);
    setStrokes(next);
  }

  return (
    <section className="whiteboard" aria-label="Whiteboard">
      <header>
        <h1>Whiteboard</h1>
        <Button aria-label="Undo" title="Undo" shape="circle" disabled={!strokes.length && !cleared.length}
          onClick={() => {
            if (drawing.current) return;
            replace(cleared.length ? cleared : strokes.slice(0, -1));
            setCleared([]);
          }}><Undo2 /></Button>
        <Button disabled={!strokes.length} onClick={() => {
          if (drawing.current) return;
          setCleared(strokes);
          replace([]);
          setErasing(false);
        }}><Trash2 size={20} /> Clear</Button>
      </header>
      <div className="whiteboard-tools">
        <div role="group" aria-label="Drawing tools">
          <Button aria-pressed={!erasing} onClick={() => setErasing(false)}><PenLine /> Pen</Button>
          <Button aria-pressed={erasing} onClick={() => setErasing(true)}><Eraser /> Eraser</Button>
        </div>
        <div role="group" aria-label="Pen colors">
          {(Object.keys(inks) as Ink[]).map((color) => (
            <Button key={color} shape="circle" variant="quiet" aria-label={color} title={color}
              aria-pressed={!erasing && ink === color} onClick={() => { setInk(color); setErasing(false); }}>
              <span style={{ backgroundColor: inks[color] }}>{!erasing && ink === color && <Check />}</span>
            </Button>
          ))}
        </div>
      </div>
      <canvas ref={canvas} aria-label="Drawing area" data-wall-swipe="local"
        onPointerDown={begin} onPointerMove={move} onPointerUp={finish}
        onPointerCancel={finish} onLostPointerCapture={finish} />
    </section>
  );
}
