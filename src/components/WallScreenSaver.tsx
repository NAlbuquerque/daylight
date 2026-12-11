import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RegionalPreferences } from '../domain/dashboard';
import type { ScreenSaverSettings } from '../domain/screenSaver';
import { formatClock } from '../lib/format';
import { useClockTime } from '../lib/useClockTime';
import { LetterBoard } from '../modules/letter-board/LetterBoard';
import type { BoardSettings } from '../modules/letter-board/message';
import { Button } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import './screen-saver.css';

function PhotoTile({ source }: { source: string }) {
  const [photos, setPhotos] = useState<{ current?: string; previous?: string }>({});
  const next = photos.current !== source ? source : undefined;
  return <div className="screen-saver-tile">
    {photos.previous && photos.previous !== next && <img key={photos.previous} src={photos.previous} alt="" />}
    {photos.current && <img key={photos.current} className="screen-saver-tile-current" src={photos.current} alt=""
      onAnimationEnd={() => setPhotos((state) => ({ current: state.current }))} />}
    {next && <img key={next} className="screen-saver-tile-next" src={next} alt="" decoding="async"
      onLoad={() => setPhotos(({ current }) => ({ current: next, previous: current }))} />}
  </div>;
}

function rotateScreenSaverPhotos(ids: readonly string[], visible: string[], tileIndex: number) {
  const next = [...visible];
  const tile = tileIndex % visible.length;
  const first = ids.indexOf(visible[tile]);
  for (let offset = 1; offset < ids.length; offset++) {
    const candidate = ids[(first + offset) % ids.length];
    if (visible.includes(candidate)) continue;
    next[tile] = candidate;
    return next;
  }
  const neighbor = (tile + 1) % visible.length;
  [next[tile], next[neighbor]] = [next[neighbor], next[tile]];
  return next;
}

function PhotoMasonry({ sources }: { sources: string[] }) {
  const [library] = useState(sources);
  const [photos, setPhotos] = useState(() => library.slice(0, 6));
  useEffect(() => {
    if (library.length < 2) return;
    let tile = 0;
    const timer = window.setInterval(() => {
      const index = tile++;
      setPhotos((visible) => rotateScreenSaverPhotos(library, visible, index));
    }, 12_000);
    return () => window.clearInterval(timer);
  }, [library]);

  const split = photos.length === 2 ? 1 : Math.ceil(photos.length / 2);
  return <div className="screen-saver-masonry" data-count={photos.length}>
    <div>{photos.slice(0, split).map((id, index) => <PhotoTile key={index} source={id} />)}</div>
    {photos.length > 1 && <div>{photos.slice(split).map((id, index) => <PhotoTile key={index} source={id} />)}</div>}
  </div>;
}

function PhotoClock({ preferences }: { preferences: RegionalPreferences }) {
  const now = useClockTime();
  const display = formatClock(now, preferences);
  return <div className="screen-saver-clock">
    <time dateTime={now.toISOString()} aria-label={display.label}>
      <span aria-hidden="true">{display.time}</span>
      {display.period && <span className="screen-saver-clock-period" aria-hidden="true">{display.period}</span>}
    </time>
    <p>{display.date}</p>
  </div>;
}

export function WallScreenSaver({ style, photoSources, board, clockPreferences, dismiss, preview = false }: {
  style: ScreenSaverSettings['style'];
  photoSources: string[];
  preview?: boolean;
  board: BoardSettings;
  clockPreferences?: RegionalPreferences;
  dismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return <DialogPanel ref={dialog} data-maximized="true" className="wall-screen-saver" aria-label={preview ? 'Screen saver preview' : 'Screen saver'}
    onCancel={(event) => { event.preventDefault(); dismiss(); }}>
    {style === 'photos'
      ? <>
        <PhotoMasonry key={photoSources.join(',')} sources={photoSources} />
        {clockPreferences && <PhotoClock preferences={clockPreferences} />}
      </>
      : <LetterBoard as="section" settings={board} />}
    <Button autoFocus className="screen-saver-dismiss" onClick={dismiss}>Dismiss</Button>
  </DialogPanel>;
}
