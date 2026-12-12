import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { RegionalPreferences } from '../domain/dashboard';
import { screenSaverPhotoSizesEndpoint, screenSaverPhotoUrl, type ScreenSaverSettings } from '../domain/screenSaver';
import { formatClock } from '../lib/format';
import { useClockTime } from '../lib/useClockTime';
import { LetterBoard } from '../modules/letter-board/LetterBoard';
import type { BoardSettings } from '../modules/letter-board/message';
import { Button } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import {
  fitPhotoSelection, photoCompositionAt, photoRows, portraitColumnShare, portraitTileCount,
  rotatePhotos, sixPhotoLayouts, startingPhotos,
} from './screenSaverPhotos';
import './screen-saver.css';

const clockPositionInterval = 5 * 60_000;
const clockFadeDuration = 1600;

function PhotoMasonry({ sources, shuffle }: { sources: string[]; shuffle: boolean }) {
  const [library] = useState(sources);
  const [photos, setPhotos] = useState<{
    portraitLibrary: string[];
    landscapeLibrary: string[];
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
          const isPortrait = (source: string) => (ratios.get(source) ?? Infinity) <= 1;
          setPhotos({
            portraitLibrary: library.filter(isPortrait),
            landscapeLibrary: library.filter((source) => !isPortrait(source)),
            ratios,
          });
        }
      });
    return () => controller.abort();
  }, [library]);
  return photos ? <PhotoPrints {...photos} shuffle={shuffle} /> : null;
}

function PhotoPrints({ portraitLibrary, landscapeLibrary, ratios, shuffle }: {
  portraitLibrary: string[];
  landscapeLibrary: string[];
  ratios: ReadonlyMap<string, number>;
  shuffle: boolean;
}) {
  const currentCount = portraitTileCount(portraitLibrary.length, landscapeLibrary.length > 0);
  const canShowSix = portraitLibrary.length + landscapeLibrary.length >= 6 && landscapeLibrary.length > 0;
  const [frame, setFrame] = useState(() => {
    const composition = photoCompositionAt(0, canShowSix);
    const landscape = startingPhotos(landscapeLibrary, shuffle, 1);
    const count = composition === 'current' ? currentCount : 5;
    const portraits = startingPhotos(portraitLibrary, shuffle, count);
    const secondary = composition === 'current' || portraitLibrary.length >= 5
      ? portraitLibrary : [...portraitLibrary, ...landscapeLibrary.filter((source) => source !== landscape[0])];
    return {
      composition,
      secondary: fitPhotoSelection(secondary, portraits, count, shuffle ? Math.random() : undefined),
      landscape,
      landscapeRow: Math.floor(Math.ceil(currentCount / 2) / 2),
    };
  });
  useEffect(() => {
    const rotatePortraits = portraitLibrary.length > 1;
    const rotateLandscapes = landscapeLibrary.length > 1;
    if (!rotatePortraits && !rotateLandscapes) return;
    let step = 0;
    let secondaryIndex = 0;
    const timer = window.setInterval(() => {
      const random = shuffle ? Math.random() : undefined;
      const composition = photoCompositionAt(++step, canShowSix);
      const count = composition === 'current' ? currentCount : 5;
      const changeLandscape = rotateLandscapes && (!rotatePortraits || (step - 1) % (currentCount + 1) === 0);
      const index = changeLandscape ? secondaryIndex : secondaryIndex++;
      setFrame((previous) => {
        const otherLandscapes = landscapeLibrary.filter((source) => !previous.secondary.includes(source));
        const wideCandidates = otherLandscapes.length > 1 ? otherLandscapes : landscapeLibrary;
        const landscape = changeLandscape
          ? rotatePhotos(wideCandidates, previous.landscape, 0, random) : previous.landscape;
        const secondaryLibrary = composition === 'current' || portraitLibrary.length >= 5
          ? portraitLibrary : [...portraitLibrary, ...landscapeLibrary.filter((source) => source !== landscape[0])];
        const secondary = fitPhotoSelection(secondaryLibrary, previous.secondary, count, random);
        const moveWideRow = count > 0 && (changeLandscape || (!rotateLandscapes && (index + 1) % count === 0));
        return {
          composition,
          secondary: changeLandscape ? secondary : rotatePhotos(secondaryLibrary, secondary, index, random),
          landscape,
          landscapeRow: previous.landscapeRow + (moveWideRow ? 1 : 0),
        };
      });
    }, 12_000);
    return () => window.clearInterval(timer);
  }, [canShowSix, currentCount, portraitLibrary, landscapeLibrary, shuffle]);

  const { composition, secondary, landscape, landscapeRow } = frame;
  const [widePhoto] = landscape;
  const aspect = (source: string) => ratios.get(source) ?? 1.4;
  const wideTrack = widePhoto ? `minmax(0, min(48dvh, calc(100vi / ${aspect(widePhoto)})))` : '';
  let tracks: string[];
  let tiles: { source: string; style: CSSProperties }[];
  if (composition === 'current') {
    const rows = photoRows(secondary, widePhoto, landscapeRow);
    tracks = rows.map(({ landscape: wide, sources }) => {
      if (wide && secondary.length) return wideTrack;
      const combined = sources.reduce((sum, source) => sum + Math.max(0.55, aspect(source)), 0);
      return `minmax(0, ${10 / combined}fr)`;
    });
    tiles = rows.flatMap(({ sources: row }, index) => {
      const firstShare = row.length === 2 ? portraitColumnShare(aspect(row[0]), aspect(row[1])) : 1;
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
    tiles.push({ source: widePhoto, style: { gridRow: layout.landscapeRow, gridColumn: '1 / -1' } });
  }

  return <div className="screen-saver-masonry" data-composition={composition} data-count={tiles.length}
    style={{ gridTemplateRows: tracks.join(' ') }}>
    {tiles.map(({ source, style }) => (
      <div className="screen-saver-tile" key={source} data-landscape={source === widePhoto} style={style}>
        <img className="screen-saver-tile-current" src={source} alt="" decoding="async" />
      </div>
    ))}
  </div>;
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

export function WallScreenSaver({ style, photoSources, board, shufflePhotos = false, clockPreferences, dismiss, preview = false }: {
  style: ScreenSaverSettings['style'];
  photoSources: string[];
  shufflePhotos?: boolean;
  preview?: boolean;
  board: BoardSettings;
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
        <PhotoMasonry key={`${shufflePhotos}:${photoSources.join(',')}`} sources={photoSources} shuffle={shufflePhotos} />
        {clockPreferences && <PhotoClock preferences={clockPreferences} />}
      </>
      : <LetterBoard as="section" settings={board} />}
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
