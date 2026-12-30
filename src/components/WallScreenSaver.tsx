import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import type { RegionalPreferences } from '../domain/dashboard';
import { boardPhase, shiftBoard } from './boardProtection';
import { availableBoardSource, boardSelection, defaultBoardProtection, pickBoardPreset, screenSaverPhotoSizesEndpoint, screenSaverPhotoUrl, type ScreenSaverSettings } from '../domain/screenSaver';
import { clockEvents, type ClockAgenda } from './clockAgenda';
import { formatClock, formatTime } from '../lib/format';
import { useClockTime } from '../lib/useClockTime';
import { LetterBoard } from '../modules/letter-board/LetterBoard';
import type { BoardSettings } from '../modules/letter-board/message';
import { DialogPanel } from '../ui/Panel';
import {
  photoCompositionAt, photoOrder, photoRows, portraitColumnShare, portraitTileCount,
  replacePhotoSet, rotatePhotos, sixPhotoLayouts,
} from './screenSaverPhotos';
import { Trivia } from './Trivia';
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

function SaverClock({ preferences }: { preferences: RegionalPreferences }) {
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

function ShiftingBoard({ settings, enabled }: { settings: BoardSettings; enabled: boolean }) {
  const [position, setPosition] = useState({ x: 0, y: 0 });
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => {
      const random = Math.random();
      setPosition((current) => shiftBoard(current, random));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  return <div className="screen-saver-board" style={enabled ? {
    inset: -8, translate: `${position.x}px ${position.y}px`,
  } : undefined}>
    <LetterBoard as="section" settings={settings} />
  </div>;
}

type SaverProps = Pick<ScreenSaverSettings, 'style' | 'triviaTopics' | 'boardSource' | 'shufflePhotos' | 'protection'> & {
  photoSources: string[];
  preview?: boolean;
  board: BoardSettings;
  preferences: RegionalPreferences;
  showClock?: boolean;
  agenda?: ClockAgenda;
};

function SaverPhotos({ photoSources, shufflePhotos = false, preferences, showClock }: SaverProps) {
  return <>
    <PhotoMasonry sources={photoSources} shuffle={shufflePhotos} />
    {showClock && <SaverClock preferences={preferences} />}
  </>;
}

function AgendaClock({ agenda, preferences }: SaverProps) {
  const now = useClockTime();
  const display = formatClock(now, preferences);
  const events = agenda ? clockEvents(agenda, now, preferences.timeZone) : [];
  const calendar = agenda?.calendar;
  const data = calendar?.data;
  const stale = calendar?.refreshFailed || calendar?.week?.unavailable?.length
    || (data?.status === 'ready' && data.unavailable?.length);
  const message = !agenda || data?.status === 'wall-only' ? 'Calendar events appear on the wall.'
    : data?.status === 'loading' ? 'Loading calendar…'
    : data?.status === 'offline' ? 'Calendar unavailable'
    : stale ? 'Calendar may be out of date'
    : !events.length ? 'No upcoming events' : undefined;

  return <section className="agenda-clock">
    <time dateTime={now.toISOString()} aria-label={display.label}>
      {display.time}{display.period && <span className="screen-saver-clock-period">{display.period}</span>}
    </time>
    <p>{display.date}</p>
    {events.length > 0 && <ul aria-label="Upcoming events">
      {events.map(({ event, date, color, today, tomorrow }) => {
        const day = today ? '' : tomorrow ? 'Tomorrow' : date.toLocaleDateString(preferences.locale, {
          timeZone: preferences.timeZone, weekday: 'short', day: 'numeric', month: 'short',
        });
        return <li key={event.id}>
          <span>{day && <small>{day}</small>}{event.allDay ? 'All day' : formatTime(date, preferences)}</span>
          <strong style={{ borderColor: color }}>{event.title}</strong>
        </li>;
      })}
    </ul>}
    {message && <small>{message}</small>}
  </section>;
}

function SaverBoard(props: SaverProps) {
  const { board, boardSource: source, preview, protection = defaultBoardProtection, photoSources } = props;
  // Previews have their own sequence and never advance the wall's rotation.
  const key = preview ? 'daylight.board-preview-last' : 'daylight.board-saver-last';
  const [start] = useState(() => {
    let previous: string | undefined;
    try { previous = localStorage.getItem(key) ?? undefined; } catch { /* Storage may be disabled. */ }
    return { previous, random: Math.random() };
  });
  const ids = boardSelection(board, availableBoardSource(board, source))?.presetIds ?? [];
  const first = pickBoardPreset(board, source, start.random, start.previous);
  const [turn, setTurn] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const { photos, offset, duration } = boardPhase(turn, protection, ids.length, photoSources.length > 0);
  const id = first && !photos ? ids[(ids.indexOf(first) + offset) % ids.length] : undefined;
  useEffect(() => {
    if (!duration) return;
    const delay = duration * 60_000;
    const fade = window.setTimeout(() => setLeaving(true), delay - 600);
    const next = window.setTimeout(() => {
      setTurn((current) => current + 1);
      setLeaving(false);
    }, delay);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(next);
    };
  }, [duration, turn]);
  useEffect(() => {
    if (!id) return;
    try { localStorage.setItem(key, id); } catch { /* The board still displays without storage. */ }
  }, [id, key]);
  const preset = board.presets?.find((candidate) => candidate.id === id);
  return <div className="screen-saver-cycle" data-leaving={leaving}>
    {photos ? <SaverPhotos {...props} /> : <ShiftingBoard settings={preset?.board ?? board} enabled={protection.pixelShift} />}
  </div>;
}

export function WallScreenSaver({ dismiss, onDialog, ...props }: SaverProps & {
  dismiss: () => void;
  onDialog?: (element: HTMLDialogElement | null) => void;
}) {
  const { style, preview } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // Reserve the dismiss button's focus cue for keyboard navigation.
    element?.focus({ preventScroll: true });
    onDialog?.(element);
    return () => { onDialog?.(null); element?.close(); };
  }, [onDialog]);

  return <DialogPanel ref={dialog} data-maximized="true" className="wall-screen-saver" aria-label={preview ? 'Screen saver preview' : 'Screen saver'}
    onKeyDown={(event) => {
      if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        dismiss();
      }
    }}
    onCancel={(event) => { event.preventDefault(); dismiss(); }}>
    {style === 'clock' ? <AgendaClock {...props} />
      : style === 'trivia' ? <div className="trivia-saver">
        <Trivia preview={preview} topics={props.triviaTopics} />
        <SaverClock preferences={props.preferences} />
      </div>
      : style === 'photos' ? <SaverPhotos {...props} /> : <SaverBoard {...props} />}
    <button type="button" className="screen-saver-dismiss" onClick={dismiss}
      aria-label={preview ? 'Close screen saver preview' : 'Dismiss screen saver'} />
  </DialogPanel>;
}
