import { ArrowUpRight, LibraryBig, Music2, Pause, Play, SkipBack, SkipForward, Speaker } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { Favorites } from './Favorites';
import { GroupVolume } from './GroupVolume';
import { SonosRooms } from './SonosRooms';
import { transferFavoriteRecord } from './favoriteTransition';
import { isSonosPlaying } from './visibility';
import type { SonosControls, SonosFavorite, SonosFavoriteControls, SonosLayout, SonosRoomControls, SonosState } from './types';
import './sonos.css';
import './vinyl.css';

function Artwork({ url }: { url?: string }) {
  const [failed, setFailed] = useState(false);
  return url && !failed
    ? <img className="sonos-art" src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    : <Music2 className="sonos-art" aria-hidden="true" />;
}

function RecordLabel({ url }: { url?: string }) {
  const [imageState, setImageState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const loaded = !!url && imageState === 'loaded';
  const loading = !!url && imageState === 'loading';
  return (
    <div className="sonos-record-label" data-artwork-loaded={loaded}>
      {!loaded && (
        <div className="sonos-record-label-status" role="status" data-loading={loading}>
          <Music2 aria-hidden="true" />
          <span>{loading ? 'Loading artwork' : url ? 'Artwork unavailable' : 'No artwork'}</span>
        </div>
      )}
      {url && imageState !== 'failed' && (
        <img className="sonos-art" src={url} alt="" referrerPolicy="no-referrer"
          onLoad={() => setImageState('loaded')} onError={() => setImageState('failed')} />
      )}
    </div>
  );
}

function playbackTitle(state: Extract<SonosState, { status: 'ready' }>) {
  if (state.title) return state.title;
  switch (state.transport) {
    case 'PLAYING': return 'Playing audio';
    case 'TRANSITIONING': return 'Loading audio…';
    case 'PAUSED_PLAYBACK': return 'Paused';
    case 'STOPPED':
    case 'NO_MEDIA_PRESENT': return 'Nothing playing';
    default: return 'Playback status unavailable';
  }
}

type ReadySonos = Extract<SonosState, { status: 'ready' }>;

function PlayingRooms({ rooms, transport }: Pick<ReadySonos, 'rooms' | 'transport'>) {
  if (!rooms.length) return null;
  const names = rooms.join(' · ');
  return (
    <p className="sonos-rooms" data-playing={transport === 'PLAYING'}>
      <span className="sonos-room-names" title={names}>{names}</span>
      <span className="sonos-room-icon" aria-hidden="true"><Speaker size={15} /></span>
    </p>
  );
}

function clockTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

function TrackProgress({ elapsed, duration }: NonNullable<ReadySonos['progress']>) {
  return (
    <div className="sonos-progress">
      <progress aria-label="Track progress" value={elapsed} max={duration} />
      <div className="sonos-progress-times" aria-hidden="true">
        <span>{clockTime(elapsed)}</span>
        <span>−{clockTime(duration - elapsed)}</span>
      </div>
    </div>
  );
}

function PlaybackControls({ state, pending, send, showProgress, verticalVolume, showVolume = true }: Pick<SonosControls, 'pending' | 'send'> & {
  state: ReadySonos;
  showProgress?: boolean;
  verticalVolume?: boolean;
  showVolume?: boolean;
}) {
  const playing = state.transport === 'PLAYING';
  return (
    <div className="sonos-playback">
      {showProgress && state.progress && <TrackProgress {...state.progress} />}
      <div className="sonos-controls" role="group" aria-label="Sonos playback">
        <Button variant="quiet" shape="circle" aria-label="Previous track" disabled={pending} onClick={() => void send('Previous')}><SkipBack aria-hidden="true" /></Button>
        <Button shape="circle" className="sonos-play-toggle" aria-label={playing ? 'Pause' : 'Play'} variant="primary" disabled={pending || state.transport === 'TRANSITIONING'}
          onClick={() => void send(playing ? 'Pause' : 'Play')}>
          {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </Button>
        <Button variant="quiet" shape="circle" aria-label="Next track" disabled={pending} onClick={() => void send('Next')}><SkipForward aria-hidden="true" /></Button>
      </div>
      {showVolume && state.volume !== undefined && <GroupVolume volume={state.volume} pending={pending} send={send} vertical={verticalVolume} muted={state.muted} />}
    </div>
  );
}

type CardProps = { state?: SonosState; onOpen?: () => void; controls?: SonosControls; layout?: SonosLayout; favorites?: SonosFavoriteControls };

export function SonosCard(props: CardProps) {
  if (props.favorites) return <SonosFavoritesCard {...props} favorites={props.favorites} />;
  return props.layout === 'vinyl' ? <VinylCard {...props} /> : <CompactCard {...props} />;
}

function SonosFavoritesCard({ state, favorites, onOpen, controls, layout }: CardProps & { favorites: SonosFavoriteControls }) {
  const stage = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLButtonElement>(null);
  const [selection, setSelection] = useState<{ button: HTMLButtonElement; confirmed: boolean; playing: boolean }>();
  const [keepPaused, setKeepPaused] = useState(false);
  const [error, setError] = useState('');
  const playing = isSonosPlaying(state);
  const transitioning = state?.status === 'ready' && state.transport === 'TRANSITIONING';
  const paused = state?.status === 'ready' && state.transport === 'PAUSED_PLAYBACK';
  const showPlayer = playing || (paused && keepPaused) || (transitioning && (!selection || selection.playing));
  if (playing && !keepPaused) setKeepPaused(true);
  if (!playing && !paused && !transitioning && keepPaused) setKeepPaused(false);
  if (selection && !selection.playing && playing) setSelection({ ...selection, playing: true });
  if (selection?.playing && !showPlayer) setSelection(undefined);
  const source = showPlayer ? selection?.button : undefined;

  useLayoutEffect(() => {
    const view = stage.current;
    if (!view) return;
    if (source) {
      returnFocus.current = source;
      const cancel = transferFavoriteRecord(view, source);
      if (document.activeElement === document.body || view.contains(document.activeElement)) {
        view.querySelector<HTMLButtonElement>('.sonos-vinyl-quick-playback')?.focus({ preventScroll: true });
      }
      return cancel;
    }
    if (!showPlayer && returnFocus.current) {
      if (document.activeElement === document.body || view.contains(document.activeElement)) {
        returnFocus.current.focus({ preventScroll: true });
      }
      returnFocus.current = null;
    }
  }, [showPlayer, source]);

  const waiting = !!selection?.confirmed && !selection.playing;
  useEffect(() => {
    if (!waiting) return;
    const timeout = window.setTimeout(() => {
      setSelection(undefined);
      setError('Sonos did not start playback. Try again.');
    }, 15_000);
    return () => window.clearTimeout(timeout);
  }, [waiting]);

  async function play(favorite: SonosFavorite, button: HTMLButtonElement) {
    if (selection) return;
    setError('');
    setSelection({ button, confirmed: false, playing: false });
    const started = await favorites.play(favorite.id);
    setSelection((current) => current?.button === button && started ? { ...current, confirmed: true } : undefined);
    if (!started) setError('Sonos could not play that favorite. Try again.');
  }

  return (
    <div className="module sonos-stage" ref={stage}>
      <div className="sonos-favorites-view" inert={showPlayer}>
        <Favorites list={favorites.list} pending={!!controls?.pending || !!selection} error={error} onOpen={onOpen}
          onPlay={(favorite, button) => void play(favorite, button)} />
      </div>
      {showPlayer && <div className="sonos-now-playing">
        {source || layout === 'vinyl'
          ? <VinylCard state={state} onOpen={onOpen} controls={controls} quickPlayback={!!source} />
          : <CompactCard state={state} onOpen={onOpen} controls={controls} />}
        {paused && <Button className="sonos-back-to-favorites" variant="soft" shape="circle" aria-label="Browse Sonos Favorites" title="Browse Sonos Favorites"
          onClick={() => {
            returnFocus.current ??= stage.current?.querySelector<HTMLButtonElement>('.sonos-favorite[aria-current="true"]') ?? null;
            setKeepPaused(false);
          }}><LibraryBig aria-hidden="true" /></Button>}
      </div>}
    </div>
  );
}

function CompactCard({ state, onOpen, controls }: CardProps) {
  const [expanded, setExpanded] = useState(false);
  const controlId = useId();
  const ready = state?.status === 'ready' ? state : undefined;
  const title = ready ? playbackTitle(ready) : state?.status === 'unavailable' ? 'Sonos unavailable'
    : state?.status === 'disabled' ? 'Available on the configured wall' : 'Connecting…';
  return (
    <Panel as="article" className="module sonos-card" data-expanded={expanded && !!controls}>
      <Artwork key={ready?.artwork} url={ready?.artwork} />
      <div className="sonos-card-copy">
        <h2><span className="sonos-wordmark" role="img" aria-label="Sonos" /></h2>
        <p className="sonos-card-title">{title}</p>
        {ready?.artist && <small>{ready.artist}</small>}
        {ready && <PlayingRooms rooms={ready.rooms} transport={ready.transport} />}
      </div>
      {controls && <Button variant="quiet" className="ui-module-trigger sonos-card-open"
        aria-label={expanded ? 'Hide Sonos controls' : 'Show Sonos controls'} aria-expanded={expanded}
        aria-controls={controlId} onClick={() => setExpanded((open) => !open)} />}
      <div id={controlId} className="sonos-card-controls" hidden={!expanded || !controls}>
        {controls && ready && <PlaybackControls state={ready} {...controls} />}
        {controls?.error && <small role="alert">{controls.error}</small>}
        {onOpen && <Button variant="quiet" shape="circle" className="sonos-card-full" aria-label="Open Sonos app" onClick={onOpen}>
          <ArrowUpRight size={18} aria-hidden="true" />
        </Button>}
      </div>
    </Panel>
  );
}

const innerAngle = 52;
const outerAngle = 13;
const angleAt = (fraction: number) => innerAngle + (outerAngle - innerAngle) * fraction;

function VinylCard({ state, controls, onOpen, quickPlayback }: CardProps & { quickPlayback?: boolean }) {
  const ready = state?.status === 'ready' ? state : undefined;
  const trackKey = ready?.trackKey;
  const artwork = ready?.artwork;
  const fallbackKey = ready?.title ? JSON.stringify([ready.title, ready.artist]) : '';
  const playing = ready?.transport === 'PLAYING';
  const progress = ready?.progress;
  const duration = progress?.duration ?? 0;
  const lastSeekSecond = Math.max(0, duration - Math.min(5, Math.max(1, Math.floor(duration / 20))));
  const [sample, setSample] = useState<{ source: typeof progress; offset: number }>();
  useEffect(() => {
    if (!playing || !progress) return;
    const started = performance.now();
    const timer = window.setInterval(() => {
      setSample({ source: progress, offset: Math.floor((performance.now() - started) / 1_000) });
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [playing, progress]);
  const elapsed = Math.min(duration, (progress?.elapsed ?? 0) + (playing && sample?.source === progress ? sample?.offset ?? 0 : 0));

  const [expanded, setExpanded] = useState(false);
  const controlId = useId();
  const mechanism = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; offset: number; position: number; key: string; x: number; y: number; moved: boolean } | null>(null);
  const [preview, setPreview] = useState<{ key: string; position: number }>();
  const [seekTarget, setSeekTarget] = useState<{ key: string; position: number; duration: number; source: typeof progress }>();
  useEffect(() => {
    if (!seekTarget) return;
    const timeout = window.setTimeout(() => setSeekTarget(undefined), 8_000);
    return () => window.clearTimeout(timeout);
  }, [seekTarget]);
  const targetSettled = seekTarget && (controls?.error || (trackKey && trackKey !== seekTarget.key)
    || (progress && progress !== seekTarget.source && ready?.transport !== 'TRANSITIONING'
      && Math.abs(progress.elapsed - seekTarget.position) <= 4));
  if (targetSettled) setSeekTarget(undefined);
  const target = targetSettled ? undefined : seekTarget;
  const seeking = !!preview && preview.key === trackKey;
  const position = seeking ? preview.position : target?.position ?? elapsed;
  const displayDuration = duration || target?.duration || 0;
  const fraction = displayDuration ? Math.min(1, position / displayDuration) : 0;
  const canSeek = !!controls && !!trackKey && duration > 1
    && (playing || ready?.transport === 'PAUSED_PLAYBACK');
  const [record, setRecord] = useState({ key: trackKey ?? fallbackKey, trackKey, artwork,
    previous: undefined as { key: string; artwork?: string } | undefined });
  const recordKey = trackKey ?? record.trackKey ?? (fallbackKey || record.key);
  if (record.key !== recordKey) {
    setRecord({ key: recordKey, trackKey, artwork, previous: ready && record.key && record.key !== fallbackKey
      ? { key: record.key, artwork: record.artwork } : undefined });
  } else if (artwork && artwork !== record.artwork) {
    setRecord({ ...record, artwork });
  }

  function pointerAngle(event: PointerEvent) {
    const box = mechanism.current!.getBoundingClientRect();
    return Math.atan2(box.left + box.width * .95 - event.clientX,
      event.clientY - box.top - box.height * .36) * 180 / Math.PI;
  }

  function seek(seconds: number) {
    if (!canSeek || !controls || !trackKey || controls.pending) return;
    const position = Math.min(lastSeekSecond, Math.max(0, seconds));
    setSeekTarget({ key: trackKey, position, duration, source: progress });
    void controls.send({ seek: position, trackKey });
  }

  function endSeek(event: PointerEvent, commit: boolean) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    drag.current = null;
    setPreview(undefined);
    if (commit && active.moved && active.key === trackKey) seek(active.position);
  }

  return (
    <Panel as="article" className="module sonos-vinyl" aria-label="Sonos">
      <div className="sonos-vinyl-deck" data-playing={playing} data-seeking={seeking} data-seek-pending={!!target}
        data-record-changing={!!record.previous}>
        <span className="sonos-wordmark" role="img" aria-label="Sonos" />
        <div className="sonos-vinyl-mechanism" ref={mechanism}>
        <div className="sonos-vinyl-platter">
          {record.previous && <div key={`out-${record.previous.key}`} className="sonos-vinyl-disc sonos-vinyl-out" aria-hidden="true"
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget) setRecord((current) => ({ ...current, previous: undefined }));
            }}><div className="sonos-vinyl-record"><RecordLabel url={record.previous.artwork} /></div></div>}
          <div key={record.key} className={`sonos-vinyl-disc${record.previous ? ' sonos-vinyl-in' : ''}`}>
            <div className="sonos-vinyl-record"><RecordLabel key={record.artwork} url={record.artwork} /></div>
          </div>
        </div>
        <div className="sonos-vinyl-arm" style={{ '--needle-angle': `${angleAt(fraction)}deg` } as CSSProperties}>
          <button type="button" className="sonos-vinyl-needle" role="slider" aria-label="Seek track"
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)}
            aria-valuetext={`${clockTime(position)} of ${clockTime(displayDuration)}`}
            disabled={!canSeek || controls?.pending}
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0 || !trackKey || drag.current) return;
              drag.current = { id: event.pointerId, offset: angleAt(fraction) - pointerAngle(event),
                position, key: trackKey, x: event.clientX, y: event.clientY, moved: false };
              event.currentTarget.setPointerCapture(event.pointerId);
              setPreview({ key: trackKey, position });
            }}
            onPointerMove={(event) => {
              const active = drag.current;
              if (!active || active.id !== event.pointerId || active.key !== trackKey) return;
              if (!active.moved && Math.hypot(event.clientX - active.x, event.clientY - active.y) < 4) return;
              active.moved = true;
              const fraction = (pointerAngle(event) + active.offset - innerAngle) / (outerAngle - innerAngle);
              active.position = Math.min(lastSeekSecond, Math.round(Math.max(0, Math.min(1, fraction)) * duration));
              setPreview({ key: active.key, position: active.position });
            }}
            onPointerUp={(event) => endSeek(event, true)} onPointerCancel={(event) => endSeek(event, false)}
            onLostPointerCapture={(event) => endSeek(event, false)}
            onKeyDown={(event) => {
              const steps: Partial<Record<string, number>> = { ArrowLeft: position - 5, ArrowDown: position - 5,
                ArrowRight: position + 5, ArrowUp: position + 5, Home: 0, End: lastSeekSecond };
              const target = steps[event.key];
              if (target === undefined) return;
              event.preventDefault();
              seek(target);
            }} />
        </div>
        {seeking && <output className="sonos-vinyl-position">{clockTime(position)}</output>}
        </div>
        {controls && <Button variant="quiet" className="ui-module-trigger sonos-vinyl-reveal"
          aria-label={expanded ? 'Hide Sonos controls' : 'Show Sonos controls'} aria-expanded={expanded}
          aria-controls={controlId} onClick={() => setExpanded(!expanded)} />}
        <div id={controlId} className="sonos-vinyl-controls" inert={!expanded || !controls || !ready}>
          {controls && ready && <PlaybackControls state={ready} {...controls} verticalVolume />}
          {onOpen && <Button variant="quiet" shape="circle" className="sonos-vinyl-full" aria-label="Open Sonos app" onClick={onOpen}><ArrowUpRight aria-hidden="true" /></Button>}
        </div>
      </div>
      <div className="sonos-vinyl-copy">
        <h2>{ready ? playbackTitle(ready) : state?.status === 'disabled' ? 'Available on the configured wall' : 'Sonos unavailable'}</h2>
        {ready?.artist && <p className="sonos-vinyl-artist">{ready.artist}</p>}
        {(!!ready?.rooms.length || (quickPlayback && controls)) && <div className="sonos-vinyl-footer">
          {ready && <PlayingRooms rooms={ready.rooms} transport={ready.transport} />}
          {quickPlayback && controls && <Button shape="circle" className="sonos-vinyl-quick-playback" variant="quiet" aria-label={playing ? 'Pause' : 'Play'}
            aria-disabled={controls.pending || ready?.transport === 'TRANSITIONING'} onClick={() => {
              if (!controls.pending && ready?.transport !== 'TRANSITIONING') void controls.send(playing ? 'Pause' : 'Play');
            }}>{playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</Button>}
        </div>}
        {controls?.error && <small className="sonos-vinyl-error" role="alert">{controls.error}</small>}
      </div>
    </Panel>
  );
}

export function Sonos({ state, pending, error, send, favorites, roomControls }: SonosControls & {
  state?: SonosState; favorites?: SonosFavoriteControls; roomControls?: SonosRoomControls;
}) {
  const ready = state?.status === 'ready' ? state : undefined;
  const stopped = ready?.transport === 'STOPPED' || ready?.transport === 'NO_MEDIA_PRESENT';
  return (
    <section className="sonos-app" aria-labelledby="sonos-heading">
      <h1 id="sonos-heading"><span className="sonos-wordmark" role="img" aria-label="Sonos" /></h1>
      {error && <p className="sonos-app-error" role="alert">{error}</p>}
      <div className="sonos-app-grid">
        <Panel as="section" className="sonos-player" aria-labelledby="sonos-now-heading">
          <h2 id="sonos-now-heading">Now Playing</h2>
          <div className="sonos-player-current">
            <Artwork key={stopped ? undefined : ready?.artwork} url={stopped ? undefined : ready?.artwork} />
            <div className="sonos-track">
              {ready ? <>
                <h3>{stopped ? 'Nothing playing' : playbackTitle(ready)}</h3>
                {!stopped && ready.artist && <p>{ready.artist}</p>}
                <PlayingRooms rooms={ready.rooms} transport={ready.transport} />
              </> : <p role="status">{!state ? 'Connecting to Sonos…' : 'Sonos is unavailable. Check that the speakers are on your home network.'}</p>}
            </div>
          </div>
          {ready && <PlaybackControls state={ready} pending={pending} send={send} showProgress showVolume={false} />}
          {ready?.volume !== undefined && <div className="sonos-group-volume">
            <h3>Group volume</h3>
            <GroupVolume volume={ready.volume} pending={pending} send={send} />
          </div>}
        </Panel>
        {favorites && <Favorites list={favorites.list} pending={pending || !ready}
          onPlay={(favorite) => void favorites.play(favorite.id)} />}
        {roomControls && <SonosRooms roomControls={roomControls} current={ready?.system} pending={pending} send={send} />}
      </div>
    </section>
  );
}
