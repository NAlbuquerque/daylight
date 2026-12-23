import { BrushCleaning, Check, ImagePlus, Eraser, Moon, PenLine, Redo2, Slash, Sun, Undo2 } from 'lucide-react';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { useWallPageActive } from '../lib/wallPageActivity';
import { Button } from '../ui/Controls';
import { inks, type Ink, type Point, type Stroke } from '../domain/whiteboard';
import { photoBytes, photosEndpoint } from '../domain/photos';
import { canvasJpeg } from '../lib/preparePhoto';
import { BoardLocked, boardWriter, loadBoard } from './whiteboardStorage';
import type { AdminControls } from './useAdminAccess';
import { sweepBoard } from './whiteboardSweep';
import './whiteboard.css';

const tools = { Pen: PenLine, Line: Slash, Eraser };
const sizes = {
  Fine: { pen: 3, eraser: 20 },
  Medium: { pen: 6, eraser: 44 },
  Bold: { pen: 14, eraser: 80 },
  'Extra bold': { pen: 26, eraser: 120 },
};
type Tool = keyof typeof tools;
type Size = keyof typeof sizes;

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

const darkQuery = '(prefers-color-scheme: dark)';

function darkWall() {
  const theme = document.documentElement.dataset.appearance;
  return theme === 'dark' || (theme !== 'light' && window.matchMedia(darkQuery).matches);
}

type HistoryEntry = { stroke: Stroke; width: number; height: number } | null;
type LoadedBoard = Awaited<ReturnType<typeof loadBoard>>;

export function Whiteboard({ admin }: { admin?: AdminControls }) {
  const active = useWallPageActive();
  const [initial, setInitial] = useState<LoadedBoard>();
  const [error, setError] = useState<'locked' | 'failed'>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!active || initial) return;
    const controller = new AbortController();
    loadBoard(AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])).then(data => {
      if (!controller.signal.aborted) setInitial(data);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof BoardLocked ? 'locked' : 'failed');
    });
    return () => controller.abort();
  }, [active, initial, attempt, admin?.unlocked]);

  if (initial) return <DrawingBoard initial={initial} />;
  return <section className="whiteboard" aria-label="Whiteboard">
    <p role="status">{error === 'locked' ? 'Unlock Daylight to open the whiteboard.' : error ? 'Couldn’t load the whiteboard.' : 'Opening whiteboard…'}</p>
    {error && <Button onClick={() => {
      if (admin && error === 'locked') admin.requestUnlock();
      else { setError(undefined); setAttempt(value => value + 1); }
    }}>{admin && error === 'locked' ? 'Unlock' : 'Retry'}</Button>}
  </section>;
}

function DrawingBoard({ initial }: { initial: LoadedBoard }) {
  const saved = initial.draft ?? initial.board;
  const [saveError, setSaveError] = useState('');
  const [writer] = useState(() => boardWriter(initial.revision, setSaveError));
  const [uploading, setUploading] = useState(false);
  const [photoStatus, setPhotoStatus] = useState('');
  const active = useWallPageActive();
  const canvas = useRef<HTMLCanvasElement>(null);
  const sweep = useRef<HTMLCanvasElement>(null);
  const eraser = useRef<SVGGElement>(null);
  const preview = useRef<SVGLineElement>(null);
  const drawing = useRef<{ pointer: number; stroke: Stroke; line: boolean } | null>(null);
  const [ink, setInk] = useState<Ink>('Black');
  const [tool, setTool] = useState<Tool>('Pen');
  const [size, setSize] = useState<Size>('Medium');
  const [boardChoice, setBoardChoice] = useState(saved?.neon ?? null);
  const [dark, setDark] = useState(darkWall);
  const neon = boardChoice ?? dark;
  // A null entry clears the board without copying the previous strokes.
  const [history, setHistory] = useState<HistoryEntry[]>(() =>
    saved?.strokes.map(stroke => ({ stroke, width: saved.width, height: saved.height })) ?? []);
  const [cursor, setCursor] = useState(history.length);
  const [sweeping, setSweeping] = useState<HistoryEntry>(null);
  const empty = !history[cursor - 1];
  const sheet = sweeping ?? history[cursor - 1];

  useEffect(() => {
    if (!active || !photoStatus) return;
    const timer = window.setTimeout(() => setPhotoStatus(''), 5000);
    return () => window.clearTimeout(timer);
  }, [active, photoStatus]);

  const syncTheme = useEffectEvent(() => {
    const next = darkWall();
    if (next === dark) return;
    const current = drawing.current;
    if (cursor || current) replay(cursor, next);
    if (current?.line && current.stroke.ink) {
      preview.current!.setAttribute('stroke', inks[current.stroke.ink][Number(next)]);
    } else if (current) paint(canvas.current!.getContext('2d')!, current.stroke, next);
    setDark(next);
  });

  useLayoutEffect(() => {
    if (!active || boardChoice !== null) return;
    const media = window.matchMedia(darkQuery);
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributeFilter: ['data-appearance'] });
    media.addEventListener('change', syncTheme);
    syncTheme();
    return () => {
      observer.disconnect();
      media.removeEventListener('change', syncTheme);
    };
  }, [active, boardChoice]);

  useLayoutEffect(() => {
    if (saved?.strokes.length) {
      const board = canvas.current!;
      board.width = saved.width;
      board.height = saved.height;
      const ctx = board.getContext('2d')!;
      ctx.clearRect(0, 0, saved.width, saved.height);
      const glow = saved.neon ?? darkWall();
      for (const stroke of saved.strokes) paint(ctx, stroke, glow);
    }
    if (initial.draft) writer.save(initial.draft);
    window.addEventListener('pagehide', writer.onPageHide);
    return () => window.removeEventListener('pagehide', writer.onPageHide);
  }, [saved, initial.draft, writer]);

  function persist(entries: HistoryEntry[], position: number, choice = boardChoice) {
    const { width, height } = canvas.current!;
    const start = position ? entries.lastIndexOf(null, position - 1) + 1 : 0;
    writer.save({ width, height, neon: choice, strokes: entries.slice(start, position).map(entry => entry!.stroke) });
    setPhotoStatus('');
  }

  async function savePhoto() {
    if (drawing.current || uploading || empty) return;
    setUploading(true);
    setPhotoStatus('');
    try {
      const source = canvas.current!;
      const photo = document.createElement('canvas');
      const scale = Math.min(1, 2560 / Math.max(source.width, source.height));
      photo.width = Math.max(1, Math.round(source.width * scale));
      photo.height = Math.max(1, Math.round(source.height * scale));
      const ctx = photo.getContext('2d')!;
      ctx.fillStyle = getComputedStyle(source.parentElement!).backgroundColor;
      ctx.fillRect(0, 0, photo.width, photo.height);
      ctx.drawImage(source, 0, 0, photo.width, photo.height);
      const body = await canvasJpeg(photo, photoBytes);
      const response = await fetch(photosEndpoint, { method: 'POST', body, signal: AbortSignal.timeout(60000) });
      if (response.status === 409) setPhotoStatus('Photos is full. Remove a photo and try again.');
      else if (response.status === 401) setPhotoStatus('Unlock Daylight to save to Photos.');
      else if (!response.ok) throw new Error();
      else setPhotoStatus('Saved to Photos');
    } catch {
      setPhotoStatus('Couldn’t save to Photos. Try again.');
    } finally {
      setUploading(false);
    }
  }

  function record(stroke: Stroke | null) {
    const { width, height } = canvas.current!;
    const next = [...history.slice(0, cursor), stroke && { stroke, width, height }];
    setHistory(next);
    setCursor(next.length);
    persist(next, next.length);
  }

  function replay(position: number, glow: boolean) {
    const board = canvas.current!;
    const target = history[position - 1];
    if (target && (target.width !== board.width || target.height !== board.height)) {
      board.width = target.width;
      board.height = target.height;
    }
    const ctx = board.getContext('2d')!;
    ctx.clearRect(0, 0, board.width, board.height);
    const start = position ? history.lastIndexOf(null, position - 1) + 1 : 0;
    for (let i = start; i < position; i++) paint(ctx, history[i]!.stroke, glow);
  }

  function clearBoard() {
    if (drawing.current || empty) return;
    // Commit immediately. Only the old pixels stay until the sweep finishes.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) replay(0, neon);
    else setSweeping(sheet);
    record(null);
    if (tool === 'Eraser') setTool('Pen');
  }

  function finishSweep() {
    if (!sweeping) return;
    replay(0, neon);
    setSweeping(null);
  }

  useLayoutEffect(() => {
    if (!active || !sweeping) return;
    const board = canvas.current!;
    return sweepBoard(board, sweep.current!, () => {
      board.getContext('2d')!.clearRect(0, 0, board.width, board.height);
      setSweeping(null);
    });
  }, [active, sweeping]);

  function seek(position: number) {
    if (drawing.current) return;
    setSweeping(null);
    replay(position, neon);
    setCursor(position);
    persist(history, position);
  }

  function showEraser(board: HTMLCanvasElement, at: Point, width: number) {
    const ring = eraser.current!;
    ring.ownerSVGElement!.setAttribute('viewBox', `0 0 ${board.width} ${board.height}`);
    ring.setAttribute('transform', `translate(${at.x} ${at.y}) scale(${width / 2})`);
  }

  function begin(event: PointerEvent<HTMLCanvasElement>) {
    if (!active || !event.isPrimary || event.button !== 0 || drawing.current || (tool === 'Eraser' && empty)) return;
    const board = event.currentTarget;
    // Keep one coordinate space for the drawing even when the display rotates.
    if (empty) {
      // Let the blank sheet expand before measuring a new stroke after rotation.
      if (sweeping) flushSync(() => setSweeping(null));
      board.width = board.clientWidth;
      board.height = board.clientHeight;
    }
    board.setPointerCapture(event.pointerId);
    const first = point(event);
    const width = tool === 'Eraser' ? sizes[size].eraser : sizes[size].pen;
    const stroke = { ink: tool === 'Eraser' ? null : ink, width, points: [first] };
    drawing.current = { pointer: event.pointerId, stroke, line: tool === 'Line' };
    if (tool === 'Eraser') showEraser(board, first, width);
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
    if (!current) {
      if (active && !empty && tool === 'Eraser' && event.pointerType !== 'touch') {
        showEraser(event.currentTarget, point(event), sizes[size].eraser);
      }
      return;
    }
    if (current.pointer !== event.pointerId) return;
    const { points } = current.stroke;
    const next = point(event);
    if (!current.stroke.ink) showEraser(event.currentTarget, next, current.stroke.width);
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
    eraser.current!.removeAttribute('transform');
    if (current.line) {
      preview.current!.removeAttribute('stroke');
      paint(canvas.current!.getContext('2d')!, current.stroke, neon);
    }
    record(current.stroke);
  }

  useLayoutEffect(() => {
    eraser.current!.removeAttribute('transform');
  }, [active, tool, size, empty]);

  const finishOnLeave = useEffectEvent(() => {
    finishSweep();
    commit();
  });
  useEffect(() => {
    if (!active) finishOnLeave();
  }, [active]);

  function finish(event: PointerEvent<HTMLCanvasElement>) {
    if (drawing.current?.pointer !== event.pointerId) return;
    if (event.type === 'pointerup') move(event);
    commit();
    if (event.type === 'pointerup' && event.pointerType === 'mouse' && tool === 'Eraser') {
      showEraser(event.currentTarget, point(event), sizes[size].eraser);
    }
  }

  return (
    <section className="whiteboard" aria-label="Whiteboard" data-neon={neon}>
      <header>
        <h1>Whiteboard</h1>
        <div role="group" aria-label="History">
          <Button aria-label="Undo" title="Undo" variant="quiet" shape="circle" disabled={!cursor}
            onClick={() => seek(cursor - 1)}><Undo2 /></Button>
          <Button aria-label="Redo" title="Redo" variant="quiet" shape="circle" disabled={cursor === history.length}
            onClick={() => seek(cursor + 1)}><Redo2 /></Button>
        </div>
        <Button aria-label="Clear" disabled={empty} onClick={clearBoard}>
          <BrushCleaning aria-hidden="true" /><span>Clear</span>
        </Button>
        <Button aria-label="Save to Photos" title="Save to Photos" disabled={empty || uploading} onClick={savePhoto}>
          <ImagePlus size={20} /><span>{uploading ? 'Saving…' : 'Save to Photos'}</span>
        </Button>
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
        <div role="group" aria-label="Pen colors and board mode" className="whiteboard-colors">
          {(Object.keys(inks) as Ink[]).map((color) => {
            const label = neon && color === 'Black' ? 'White' : color;
            const selected = tool !== 'Eraser' && ink === color;
            return <Button key={color} shape="circle" variant="quiet" aria-label={label} title={label}
              aria-pressed={selected} onClick={() => { setInk(color); if (tool === 'Eraser') setTool('Pen'); }}>
              <span style={{ backgroundColor: inks[color][Number(neon)] }}>{selected && <Check size={20} strokeWidth={3} />}</span>
            </Button>;
          })}
          <Button className="whiteboard-mode" shape="circle" variant="quiet" aria-label="Neon"
            title={neon ? 'Switch to light board' : 'Switch to Neon'} aria-pressed={neon} onClick={() => {
              if (drawing.current) return;
              finishSweep();
              if (!empty) replay(cursor, !neon);
              setBoardChoice(!neon);
              persist(history, cursor, !neon);
            }}>
            {neon ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
          </Button>
        </div>
      </div>
      <div className="whiteboard-space">
        <div className="whiteboard-paper" style={sheet ? {
          width: `min(100cqw, 100cqh * ${sheet.width / sheet.height})`,
          height: 'auto',
          aspectRatio: `${sheet.width} / ${sheet.height}`,
        } : undefined}>
          {photoStatus && <div role="status">{photoStatus}</div>}
          {saveError && <div role="alert">{saveError} <Button onClick={writer.retry}>Retry</Button></div>}
          <canvas ref={canvas} aria-label="Drawing area" data-wall-swipe="local"
            onPointerDown={begin} onPointerMove={move} onPointerUp={finish}
            onPointerLeave={() => { if (!drawing.current) eraser.current!.removeAttribute('transform'); }}
            onPointerCancel={finish} onLostPointerCapture={finish} />
          {sweeping && <canvas ref={sweep} className="whiteboard-sweep" aria-hidden="true" />}
          <svg aria-hidden="true" preserveAspectRatio="none">
            <line ref={preview} strokeLinecap="round" />
            <g ref={eraser} className="whiteboard-eraser" fill="none">
              <circle r="1" stroke="black" strokeWidth="3" vectorEffect="non-scaling-stroke" />
              <circle r="1" stroke="white" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            </g>
          </svg>
        </div>
      </div>
    </section>
  );
}
