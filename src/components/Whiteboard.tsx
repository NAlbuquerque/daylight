import { Check, Eraser, Moon, PenLine, Redo2, Slash, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState, type PointerEvent } from 'react';
import { useWallPageActive } from '../lib/wallPageActivity';
import { Button } from '../ui/Controls';
import './whiteboard.css';

const inks = {
  Black: ['#232937', '#f5faff'], Blue: ['#1661d1', '#43deff'], Green: ['#007d56', '#42ff99'],
  Orange: ['#ce6200', '#ffbd38'], Red: ['#d62945', '#ff4265'], Purple: ['#8040c6', '#cd80ff'],
};
const tools = { Pen: PenLine, Line: Slash, Eraser };
const sizes = {
  Fine: { pen: 3, eraser: 20 },
  Medium: { pen: 6, eraser: 44 },
  Bold: { pen: 14, eraser: 80 },
};
type Ink = keyof typeof inks;
type Tool = keyof typeof tools;
type Size = keyof typeof sizes;
type Point = { x: number; y: number };
type Stroke = { ink: Ink | null; width: number; points: Point[] };

function paint(ctx: CanvasRenderingContext2D, { ink, width, points }: Stroke, neon: boolean, start = 0) {
  ctx.globalCompositeOperation = ink ? 'source-over' : 'destination-out';
  ctx.strokeStyle = ink ? inks[ink][Number(neon)] : '#000';
  ctx.shadowColor = ctx.strokeStyle;
  ctx.shadowBlur = neon && ink ? 10 : 0;
  ctx.lineWidth = width;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  if (points.length === 1) {
    ctx.fillStyle = ctx.strokeStyle;
    ctx.arc(points[0].x, points[0].y, width / 2, 0, 2 * Math.PI);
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
  const preview = useRef<SVGLineElement>(null);
  const drawing = useRef<{ pointer: number; stroke: Stroke; line: boolean } | null>(null);
  const [ink, setInk] = useState<Ink>('Black');
  const [tool, setTool] = useState<Tool>('Pen');
  const [size, setSize] = useState<Size>('Medium');
  const [neon, setNeon] = useState(false);
  // A null entry clears the board without copying the previous strokes.
  const [history, setHistory] = useState<(Stroke | null)[]>([]);
  const [cursor, setCursor] = useState(0);
  const empty = !history[cursor - 1];

  function record(stroke: Stroke | null) {
    setHistory((previous) => [...previous.slice(0, cursor), stroke]);
    setCursor((position) => position + 1);
  }

  function replay(position: number, glow: boolean) {
    const board = canvas.current!;
    const ctx = board.getContext('2d')!;
    ctx.clearRect(0, 0, board.width, board.height);
    const start = position ? history.lastIndexOf(null, position - 1) + 1 : 0;
    for (let i = start; i < position; i++) paint(ctx, history[i]!, glow);
  }

  function seek(position: number) {
    if (drawing.current) return;
    replay(position, neon);
    setCursor(position);
  }

  function begin(event: PointerEvent<HTMLCanvasElement>) {
    if (!active || !event.isPrimary || event.button !== 0 || drawing.current || (tool === 'Eraser' && empty)) return;
    const board = event.currentTarget;
    // Keep one coordinate space for the drawing even when the display rotates.
    if (!history.length) {
      board.width = board.clientWidth;
      board.height = board.clientHeight;
    }
    board.setPointerCapture(event.pointerId);
    const first = point(event);
    const width = tool === 'Eraser' ? sizes[size].eraser : sizes[size].pen;
    const stroke = { ink: tool === 'Eraser' ? null : ink, width, points: [first] };
    drawing.current = { pointer: event.pointerId, stroke, line: tool === 'Line' };
    if (tool === 'Line') {
      const line = preview.current!;
      line.ownerSVGElement!.setAttribute('viewBox', `0 0 ${board.width} ${board.height}`);
      line.setAttribute('stroke', inks[ink][Number(neon)]);
      line.setAttribute('stroke-width', String(width));
      line.setAttribute('x1', String(first.x));
      line.setAttribute('y1', String(first.y));
      line.setAttribute('x2', String(first.x));
      line.setAttribute('y2', String(first.y));
    } else paint(board.getContext('2d')!, stroke, neon);
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const current = drawing.current;
    if (!current || current.pointer !== event.pointerId) return;
    const { points } = current.stroke;
    const next = point(event);
    const last = points[points.length - 1];
    if (next.x === last.x && next.y === last.y) return;
    if (current.line) {
      points[1] = next;
      preview.current!.setAttribute('x2', String(next.x));
      preview.current!.setAttribute('y2', String(next.y));
      return;
    }
    points.push(next);
    paint(event.currentTarget.getContext('2d')!, current.stroke, neon, points.length - 2);
  }

  function commit() {
    const current = drawing.current;
    if (!current) return;
    drawing.current = null;
    if (current.line) {
      preview.current!.removeAttribute('stroke');
      paint(canvas.current!.getContext('2d')!, current.stroke, neon);
    }
    record(current.stroke);
  }

  const finishOnLeave = useEffectEvent(commit);
  useEffect(() => {
    if (!active) finishOnLeave();
  }, [active]);

  function finish(event: PointerEvent<HTMLCanvasElement>) {
    if (drawing.current?.pointer !== event.pointerId) return;
    if (event.type === 'pointerup') move(event);
    commit();
  }

  return (
    <section className="whiteboard" aria-label="Whiteboard" data-neon={neon}>
      <header>
        <h1>Whiteboard</h1>
        <Button aria-pressed={neon} onClick={() => {
          if (drawing.current) return;
          replay(cursor, !neon);
          setNeon(!neon);
        }}><Moon size={20} /> Neon</Button>
        <div role="group" aria-label="History">
          <Button aria-label="Undo" title="Undo" variant="quiet" shape="circle" disabled={!cursor}
            onClick={() => seek(cursor - 1)}><Undo2 /></Button>
          <Button aria-label="Redo" title="Redo" variant="quiet" shape="circle" disabled={cursor === history.length}
            onClick={() => seek(cursor + 1)}><Redo2 /></Button>
        </div>
        <Button aria-label="Clear" disabled={empty} onClick={() => {
          if (drawing.current) return;
          replay(0, neon);
          record(null);
          if (tool === 'Eraser') setTool('Pen');
        }}><Trash2 size={20} /><span>Clear</span></Button>
      </header>
      <div className="whiteboard-tools">
        <div role="group" aria-label="Drawing tools">
          {(Object.keys(tools) as Tool[]).map((name) => {
            const Icon = tools[name];
            return <Button key={name} variant="quiet" aria-label={name} title={name}
              aria-pressed={tool === name} onClick={() => setTool(name)}><Icon /><span className="whiteboard-tool-label">{name}</span></Button>;
          })}
        </div>
        <div role="group" aria-label="Stroke size">
          {(Object.keys(sizes) as Size[]).map((name) => (
            <Button key={name} shape="circle" variant="quiet" aria-label={name} title={name}
              aria-pressed={size === name} onClick={() => setSize(name)}>
              <span className="whiteboard-dot" style={{ width: sizes[name].pen + 4 }} />
            </Button>
          ))}
        </div>
        <div role="group" aria-label="Pen colors" className="whiteboard-colors">
          {(Object.keys(inks) as Ink[]).map((color) => {
            const label = neon && color === 'Black' ? 'White' : color;
            const selected = tool !== 'Eraser' && ink === color;
            return <Button key={color} shape="circle" variant="quiet" aria-label={label} title={label}
              aria-pressed={selected} onClick={() => { setInk(color); if (tool === 'Eraser') setTool('Pen'); }}>
              <span style={{ backgroundColor: inks[color][Number(neon)] }}>{selected && <Check size={20} strokeWidth={3} />}</span>
            </Button>;
          })}
        </div>
      </div>
      <div className="whiteboard-paper">
        <canvas ref={canvas} aria-label="Drawing area" data-wall-swipe="local"
          onPointerDown={begin} onPointerMove={move} onPointerUp={finish}
          onPointerCancel={finish} onLostPointerCapture={finish} />
        <svg aria-hidden="true" preserveAspectRatio="none"><line ref={preview} strokeLinecap="round" /></svg>
      </div>
    </section>
  );
}
