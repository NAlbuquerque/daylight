import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import type { RegionalPreferences } from '../domain/dashboard';
import { pickBoardPreset, screenSaverPhotoSizesEndpoint, screenSaverPhotoUrl, type ScreenSaverSettings } from '../domain/screenSaver';
import { formatClock } from '../lib/format';
import { useClockTime } from '../lib/useClockTime';
import { LetterBoard } from '../modules/letter-board/LetterBoard';
import type { BoardSettings } from '../modules/letter-board/message';
import { Button } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import {
  photoCompositionAt, photoOrder, photoRows, portraitColumnShare, portraitTileCount,
  replacePhotoSet, rotatePhotos, sixPhotoLayouts,
} from './screenSaverPhotos';
import './screen-saver.css';

const clockPositionInterval = 5 * 60_000;
const clockFadeDuration = 1600;
const layoutFadeDuration = 1200;

function PhotoMasonry({ sources, shuffle }: { sources: string[]; shuffle: boolean }) {
  const [order] = useState(() => photoOrder(sources, shuffle));
  const [photos, setPhotos] = useState<{
    landscapes: ReadonlySet<string>;
    ratios: ReadonlyMap<string, number>;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    void fetch(screenSaverPhotoSizesEndpoint, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]) })
      .then(async (response) => response.ok ? await response.json() as { aspectRatios: Record<string, number> } : undefined)
      .catch(() => undefined)
      .then((sizes) => {
        if (!controller.signal.aborted) {
          const entries = Object.entries(sizes?.aspectRatios ?? {}).filter(([, ratio]) => Number.isFinite(ratio) && ratio > 0);
          const ratios = new Map(entries.map(([id, ratio]) => [screenSaverPhotoUrl(id), ratio]));
          const landscapes = new Set(order.filter((source) => (ratios.get(source) ?? Infinity) > 1));
          setPhotos({ landscapes, ratios });
        }
      });
    return () => controller.abort();
  }, [order]);
  return photos ? <PhotoPrints {...photos} order={order} /> : null;
}

function PhotoPrints({ order, landscapes, ratios }: {
  order: readonly string[];
  landscapes: ReadonlySet<string>;
  ratios: ReadonlyMap<string, number>;
}) {
  const blackout = useRef<HTMLDivElement>(null);
  const portraitCount = order.length - landscapes.size;
  const currentCount = portraitTileCount(portraitCount, landscapes.size > 0);
  const canShowSix = order.length >= 6 && landscapes.size > 0;
  const [frame, setFrame] = useState(() => {
    const composition = photoCompositionAt(0, canShowSix);
    const count = composition === 'current' ? currentCount : 5;
    const rotation = replacePhotoSet({ order, remaining: order, secondary: [] }, landscapes, count);
    return {
      composition,
      rotation,
      landscapeRow: Math.floor(Math.ceil(currentCount / 2) / 2),
      layout: rotation,
    };
  });
  useEffect(() => {
    if (order.length < 2) return;
    let step = 0;
    let secondaryIndex = 0;
    let fade: Animation | undefined;
    const timer = window.setInterval(async () => {
      if (fade?.playState === 'running') return;
      const previousComposition = photoCompositionAt(step, canShowSix);
      const composition = photoCompositionAt(++step, canShowSix);
      const rearrangeCurrent = composition === 'current' && currentCount > 0 && landscapes.size > 0 && step % 3 === 0;
      const resetLayout = composition !== previousComposition || rearrangeCurrent;
      const count = composition === 'current' ? currentCount : 5;
      const changeWide = landscapes.size > 1 && (portraitCount < 2 || (step - 1) % (currentCount + 1) === 0);
      const index = secondaryIndex++;
      function updateFrame(previous: typeof frame) {
        if (resetLayout) {
          const rotation = replacePhotoSet(previous.rotation, landscapes, count);
          return {
            rotation,
            composition,
            landscapeRow: previous.landscapeRow + (rearrangeCurrent ? 1 : 0),
            layout: rotation,
          };
        }

        return { ...previous, rotation: rotatePhotos(previous.rotation, landscapes, index, changeWide) };
      }

      const shade = blackout.current;
      if (!resetLayout || !shade || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setFrame(updateFrame);
        return;
      }
      const timing = { duration: layoutFadeDuration, easing: 'ease-in-out' };
      const fadeOut = shade.animate({ opacity: [0, 1] }, { ...timing, fill: 'forwards' });
      fade = fadeOut;
      try {
        await fadeOut.finished;
      } catch {
        return;
      }
      // Commit the new grid while the completed outgoing fade still covers it.
      flushSync(() => setFrame(updateFrame));
      fade = shade.animate({ opacity: [1, 0] }, timing);
      fadeOut.cancel();
    }, 12_000);
    return () => {
      window.clearInterval(timer);
      fade?.cancel();
    };
  }, [canShowSix, currentCount, landscapes, order.length, portraitCount]);

  const { composition, rotation: { secondary, widePhoto }, landscapeRow, layout: geometry } = frame;
  const aspect = (source: string) => ratios.get(source) ?? 1.4;
  const wideTrack = geometry.widePhoto ? `minmax(0, min(48dvh, calc(100vi / ${aspect(geometry.widePhoto)})))` : '';
  let tracks: string[];
  let tiles: { source: string; style: CSSProperties }[];
  if (composition === 'current') {
    const rows = photoRows(secondary, widePhoto, landscapeRow);
    const sizingRows = photoRows(geometry.secondary, geometry.widePhoto, landscapeRow);
    tracks = sizingRows.map(({ landscape: wide, sources }) => {
      if (wide && secondary.length) return wideTrack;
      const combined = sources.reduce((sum, source) => sum + Math.max(0.55, aspect(source)), 0);
      return `minmax(0, ${10 / combined}fr)`;
    });
    tiles = rows.flatMap(({ sources: row }, index) => {
      const [first, second] = sizingRows[index].sources;
      const firstShare = second ? portraitColumnShare(aspect(first), aspect(second)) : 1;
      return row.map((source, column) => ({
        source,
        style: {
          gridRow: index + 1,
          gridColumn: '1 / -1',
          inlineSize: row.length === 1 ? undefined : `calc((100% - var(--masonry-gap)) * ${column === 0 ? firstShare : 1 - firstShare})`,
          justifySelf: row.length === 1 ? undefined : column === 0 ? 'start' : 'end',
        } satisfies CSSProperties,
      }));
    });
  } else {
    const layout = sixPhotoLayouts[composition];
    tracks = Array.from({ length: layout.rows }, (_, row) =>
      row + 1 === layout.landscapeRow ? wideTrack : 'minmax(0, 1fr)');
    tiles = layout.portraits.map(([gridRow, gridColumn], index) => ({
      source: secondary[index], style: { gridRow, gridColumn },
    }));
    if (widePhoto) tiles.push({ source: widePhoto, style: { gridRow: layout.landscapeRow, gridColumn: '1 / -1' } });
  }

  return <>
    <div className="screen-saver-masonry" data-composition={composition} data-count={tiles.length}
      style={{ gridTemplateRows: tracks.join(' ') }}>
      {tiles.map(({ source, style }) => (
        <div className="screen-saver-tile" key={source} data-landscape={source === widePhoto} style={style}>
          <img className="screen-saver-tile-current" src={source} alt="" decoding="async" />
        </div>
      ))}
    </div>
    <div ref={blackout} className="screen-saver-blackout" aria-hidden="true" />
  </>;
}

function PhotoClock({ preferences }: { preferences: RegionalPreferences }) {
  const now = useClockTime();
  const display = formatClock(now, preferences);
  const [edge, setEdge] = useState<'top' | 'bottom'>('top');
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    let fadeTimer: number;
    function moveClock() {
      setEdge((current) => current === 'top' ? 'bottom' : 'top');
      setLeaving(false);
    }
    const positionTimer = window.setInterval(() => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        moveClock();
        return;
      }
      setLeaving(true);
      fadeTimer = window.setTimeout(moveClock, clockFadeDuration);
    }, clockPositionInterval);
    return () => {
      window.clearInterval(positionTimer);
      window.clearTimeout(fadeTimer);
    };
  }, []);

  return <div key={edge} className="screen-saver-clock" data-edge={edge} data-leaving={leaving}
    style={{ '--clock-fade-duration': `${clockFadeDuration}ms` } as CSSProperties}>
    <time dateTime={now.toISOString()} aria-label={display.label}>
      <span aria-hidden="true">{display.time}</span>
      {display.period && <span className="screen-saver-clock-period" aria-hidden="true">{display.period}</span>}
    </time>
    <p>{display.date}</p>
  </div>;
}

function SaverBoard({ board, source, preview }: {
  board: BoardSettings;
  source: ScreenSaverSettings['boardSource'];
  preview: boolean;
}) {
  // Previews have their own sequence and never advance the wall's rotation.
  const key = preview ? 'daylight.board-preview-last' : 'daylight.board-saver-last';
  const [start] = useState(() => {
    let previous: string | undefined;
    try { previous = localStorage.getItem(key) ?? undefined; } catch { /* Storage may be disabled. */ }
    return { previous, random: Math.random() };
  });
  const id = pickBoardPreset(board, source, start.random, start.previous);
  useEffect(() => {
    if (!id) return;
    try { localStorage.setItem(key, id); } catch { /* The board still displays without storage. */ }
  }, [id, key]);
  const preset = board.presets?.find((candidate) => candidate.id === id);
  return <LetterBoard as="section" settings={preset?.board ?? board} />;
}

export function WallScreenSaver({ style, photoSources, board, boardSource, shufflePhotos = false, clockPreferences, dismiss, preview = false }: {
  style: ScreenSaverSettings['style'];
  photoSources: string[];
  shufflePhotos?: boolean;
  preview?: boolean;
  board: BoardSettings;
  boardSource?: ScreenSaverSettings['boardSource'];
  clockPreferences?: RegionalPreferences;
  dismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const dismissButton = useRef<HTMLButtonElement>(null);
  const dismissId = useId();
  const [showDismiss, setShowDismiss] = useState(false);
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    (showDismiss ? dismissButton.current : toggle.current)?.focus({ preventScroll: true });
  }, [showDismiss]);

  return <DialogPanel ref={dialog} data-maximized="true" className="wall-screen-saver" aria-label={preview ? 'Screen saver preview' : 'Screen saver'}
    onCancel={(event) => { event.preventDefault(); dismiss(); }}>
    {style === 'photos'
      ? <>
        <PhotoMasonry sources={photoSources} shuffle={shufflePhotos} />
        {clockPreferences && <PhotoClock preferences={clockPreferences} />}
      </>
      : <SaverBoard board={board} source={boardSource} preview={preview} />}
    <button ref={toggle} type="button" className="screen-saver-dismiss-toggle"
      aria-label={showDismiss ? 'Hide dismiss control' : 'Show dismiss control'}
      aria-expanded={showDismiss} aria-controls={dismissId} tabIndex={showDismiss ? -1 : 0}
      onClick={() => setShowDismiss((visible) => !visible)}
      onKeyDown={(event) => {
        if (event.key === 'Tab' && !showDismiss) {
          event.preventDefault();
          setShowDismiss(true);
        }
      }} />
    <Button ref={dismissButton} id={dismissId} hidden={!showDismiss} className="screen-saver-dismiss" onClick={dismiss}>
      Dismiss
    </Button>
  </DialogPanel>;
}
