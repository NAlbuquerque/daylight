import { Skeleton } from '../../ui/Skeleton';
import { ArrowUpRight, LibraryBig, Music2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { createContext, useContext, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { Favorites } from './Favorites';
import { GroupVolume } from './GroupVolume';
import { Sleeve, SleeveDetails } from './Sleeve';
import { useRecordingNotes } from './useRecordingNotes';
import { useSleeve } from './useSleeve';
import { SonosQueue } from './SonosQueue';
import { SpeakerBadge } from './SpeakerIcon';
import { SonosRooms } from './SonosRooms';
import { transferFavoriteArtwork, transferFavoriteRecord } from './favoriteTransition';
import { isSonosPlaying } from './visibility';
import type { SonosControls, SonosFavorite, SonosFavoriteControls, SonosLayout, SonosPlaybackContext, SonosRoomControls, SonosState } from './types';
import { useWallPageActive } from '../../lib/wallPageActivity';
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

function playbackSubtitle(state: ReadySonos) {
  const { playlist, album } = state.playbackContext ?? {};
  return [state.artist, playlist || album].filter(Boolean).join(' · ');
}

function PlaybackSource({ context }: { context?: SonosPlaybackContext }) {
  const { service, quality } = context ?? {};
  if (!service && !quality) return null;
  const name = service?.trim().toLowerCase();
  const brand = name === 'apple music' ? 'applemusic' : name === 'spotify' ? 'spotify'
    : name === 'sonos' || name?.startsWith('sonos radio') ? 'sonos' : undefined;
  return <div className="sonos-source">
    {service && <span className="sonos-service" title={service}>
      {brand && <span className="sonos-service-logo" data-brand={brand} aria-hidden="true" />}
      <span className={brand === 'sonos' ? 'sonos-service-accessible' : 'sonos-service-name'}>{service}</span>
      {brand === 'sonos' && name !== 'sonos' && <span aria-hidden="true">{service.slice(6)}</span>}
    </span>}
    {quality && <span className="sonos-quality">{quality}</span>}
  </div>;
}

function PlayingRooms({ rooms }: Pick<ReadySonos, 'rooms'>) {
  if (!rooms.length) return null;
  const names = rooms.join(', ');
  return (
    <p className="sonos-rooms">
      <SpeakerBadge count={rooms.length} />
      <span className="sonos-room-names" title={names}>{names}</span>
    </p>
  );
}

function clockTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

// Keep the tonearm and the playback button on the same clock without ticking the entire app.
const PlaybackElapsed = createContext(0);

function PlaybackClock({ state, children }: { state?: SonosState; children: ReactNode }) {
  const progress = state?.status === 'ready' ? state.progress : undefined;
  const playing = state?.status === 'ready' && state.transport === 'PLAYING';
  const duration = progress?.duration ?? 0;
  const [sample, setSample] = useState<{ source: typeof progress; offset: number }>();
  const active = useWallPageActive();
  useEffect(() => {
    if (!active || !playing || !progress?.duration) return;
    const started = performance.now();
    const timer = window.setInterval(() => {
      setSample({ source: progress, offset: Math.floor((performance.now() - started) / 1_000) });
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [active, playing, progress]);
  const elapsed = Math.min(duration, (progress?.elapsed ?? 0) + (playing && sample?.source === progress ? sample?.offset ?? 0 : 0));

  return <PlaybackElapsed value={elapsed}>{children}</PlaybackElapsed>;
}

function PlaybackRing({ duration }: { duration: number }) {
  const elapsed = useContext(PlaybackElapsed);
  const fraction = Math.max(0, Math.min(1, elapsed / duration));
  return (
    <svg className="sonos-progress" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <circle cx="24" cy="24" r="23" opacity=".22" />
      {fraction > 0 && <circle cx="24" cy="24" r="23" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - fraction}
        strokeLinecap="round" transform="rotate(-90 24 24)" />}
    </svg>
  );
}

function PlaybackControls({ state, pending, send, collapsed = false, onBrowseFavorites }: Pick<SonosControls, 'pending' | 'send'> & {
  state: ReadySonos;
  collapsed?: boolean;
  onBrowseFavorites?: () => void;
}) {
  const playing = state.transport === 'PLAYING';
  return (
    <div className="sonos-playback">
      <div className="sonos-controls" role="group" aria-label="Sonos playback">
        {!collapsed && !onBrowseFavorites && <Button variant="quiet" shape="circle" aria-label="Previous track" disabled={pending}
          onClick={() => void send('Previous')}><SkipBack aria-hidden="true" /></Button>}
        <Button shape="circle" className="sonos-play-toggle" aria-label={playing ? 'Pause' : 'Play'} variant="primary" disabled={pending || state.transport === 'TRANSITIONING'}
          onClick={() => void send(playing ? 'Pause' : 'Play')}>
          {state.progress && state.progress.duration > 0 && (playing || state.transport === 'PAUSED_PLAYBACK' || state.transport === 'TRANSITIONING') &&
            <PlaybackRing duration={state.progress.duration} />}
          {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </Button>
        {!collapsed && (onBrowseFavorites ? <CompactFavoritesButton onClick={onBrowseFavorites} /> :
          <Button variant="quiet" shape="circle" aria-label="Next track" disabled={pending}
            onClick={() => void send('Next')}><SkipForward aria-hidden="true" /></Button>)}
      </div>
    </div>
  );
}

type CardProps = { state?: SonosState; onOpen?: () => void; controls?: SonosControls; layout?: SonosLayout; favorites?: SonosFavoriteControls };

export function SonosCard(props: CardProps) {
  return (
    <PlaybackClock state={props.state}>
      {props.favorites ? <SonosFavoritesCard {...props} favorites={props.favorites} />
        : props.layout === 'vinyl' ? <VinylCard {...props} /> : <CompactCard {...props} />}
    </PlaybackClock>
  );
}

function SonosFavoritesCard({ state, favorites, onOpen, controls, layout }: CardProps & { favorites: SonosFavoriteControls }) {
  const stage = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLButtonElement>(null);
  const [selection, setSelection] = useState<{ button: HTMLButtonElement; id: string; initial?: SonosState; confirmed: boolean; playing: boolean }>();
  const [keepPaused, setKeepPaused] = useState(false);
  const [browsingFavorites, setBrowsingFavorites] = useState(false);
  const [error, setError] = useState('');
  const playing = isSonosPlaying(state);
  const transitioning = state?.status === 'ready' && state.transport === 'TRANSITIONING';
  const paused = state?.status === 'ready' && state.transport === 'PAUSED_PLAYBACK';
  const showPlayback = playing || (paused && keepPaused) || (transitioning && (!selection || selection.playing));
  const starting = !!selection && !selection.playing;
  const canShowPlayer = layout === 'compact' || showPlayback;
  const showPlayer = canShowPlayer && !browsingFavorites && !starting;
  if (playing && !keepPaused) setKeepPaused(true);
  if (!playing && !paused && !transitioning && keepPaused) setKeepPaused(false);
  if (selection && !selection.playing && selection.confirmed && playing && state !== selection.initial) {
    setSelection({ ...selection, playing: true });
    setBrowsingFavorites(false);
  }
  if (selection?.playing && !showPlayback) setSelection(undefined);
  const source = showPlayer && selection?.playing ? selection.button : undefined;
  const vinyl = layout === 'vinyl';

  useLayoutEffect(() => {
    const view = stage.current;
    if (!view) return;
    if (source) {
      if (returnFocus.current === source) return;
      returnFocus.current = source;
      const cancel = vinyl ? transferFavoriteRecord(view, source) : transferFavoriteArtwork(view, source);
      if (document.activeElement === document.body || view.contains(document.activeElement)) {
        view.querySelector<HTMLButtonElement>('.sonos-play-toggle')?.focus({ preventScroll: true });
      }
      return cancel;
    }
    if (!showPlayer && returnFocus.current) {
      if (document.activeElement === document.body || view.contains(document.activeElement)) {
        returnFocus.current.focus({ preventScroll: true });
      }
      returnFocus.current = null;
    }
  }, [showPlayer, source, vinyl]);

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
    setSelection({ button, id: favorite.id, initial: state, confirmed: false, playing: false });
    const started = await favorites.play(favorite.id);
    setSelection((current) => current?.button === button && started ? { ...current, confirmed: true } : undefined);
    if (!started) setError('Sonos could not play that favorite. Try again.');
  }

  function browseFavorites() {
    returnFocus.current ??= stage.current?.querySelector<HTMLButtonElement>('.sonos-favorite[aria-current="true"]') ?? null;
    setSelection(undefined);
    setBrowsingFavorites(true);
  }

  function goBackToPlayer() {
    setBrowsingFavorites(false);
    requestAnimationFrame(() => stage.current?.querySelector<HTMLButtonElement>(
      '.sonos-now-playing [aria-label="Browse Sonos Favorites"]',
    )?.focus({ preventScroll: true }));
  }

  return (
    <div className="module sonos-stage" ref={stage}>
      <div className="sonos-favorites-view" inert={showPlayer}>
        <Favorites showLogo list={favorites.list} library={favorites.library} pending={!!controls?.pending || starting} error={error} onOpen={onOpen}
          startingId={starting ? selection?.id : undefined}
          onBack={browsingFavorites && canShowPlayer && !starting ? goBackToPlayer : undefined}
          backLabel={vinyl ? 'Back to Vinyl player' : 'Back to Compact player'}
          onPlay={(favorite, button) => void play(favorite, button)} />
      </div>
      {(!vinyl || canShowPlayer) && <div className="sonos-now-playing" inert={!showPlayer}>
        {vinyl
          ? <VinylCard state={state} onOpen={onOpen} controls={controls} onBrowseFavorites={browseFavorites} />
          : <CompactCard state={state} onOpen={onOpen} controls={controls} onBrowseFavorites={browseFavorites} />}
      </div>}
    </div>
  );
}

function CompactFavoritesButton({ onClick }: { onClick: () => void }) {
  return <Button className="sonos-compact-favorites" variant="soft" aria-label="Browse Sonos Favorites" onClick={onClick}>
    <LibraryBig size={17} aria-hidden="true" /> Favorites
  </Button>;
}

function CompactCard({ state, onOpen, controls, onBrowseFavorites }: CardProps & {
  onBrowseFavorites?: () => void;
}) {
  const ready = state?.status === 'ready' ? state : undefined;
  const stopped = ready?.transport === 'STOPPED' || ready?.transport === 'NO_MEDIA_PRESENT';
  const title = stopped ? 'Nothing playing' : ready ? playbackTitle(ready) : state?.status === 'unavailable' ? 'Sonos unavailable'
    : state?.status === 'disabled' ? 'Available on the configured wall' : <Skeleton label="Connecting to Sonos" rows={1} />;
  const art = stopped ? undefined : ready?.artwork;
  const subtitle = ready && !stopped ? playbackSubtitle(ready) : '';
  const browseInActions = onBrowseFavorites && (!ready || stopped || ready.transport === 'PAUSED_PLAYBACK') ? onBrowseFavorites : undefined;
  return (
    <Panel as="article" className="module sonos-card" aria-label="Sonos">
      <header className="sonos-card-header">
        {ready?.rooms.length ? <PlayingRooms rooms={ready.rooms} />
          : <span className="sonos-wordmark" role="img" aria-label="Sonos" />}
        <div className="sonos-card-links">
          {onBrowseFavorites && !browseInActions && <Button variant="quiet" shape="circle" aria-label="Browse Sonos Favorites"
            title="Browse Sonos Favorites" onClick={onBrowseFavorites}><LibraryBig size={19} aria-hidden="true" /></Button>}
          {onOpen && <Button variant="quiet" shape="circle" aria-label="Open Sonos app" title="Open Sonos app" onClick={onOpen}>
            <ArrowUpRight size={19} aria-hidden="true" />
          </Button>}
        </div>
      </header>
      <div className="sonos-card-media">
        <Artwork key={art} url={art} />
        <div className="sonos-card-details">
          <div className="sonos-card-copy">
            <h2 className="sonos-card-title" title={typeof title === 'string' ? title : undefined}>{title}</h2>
            {subtitle && <p className="sonos-card-artist" title={subtitle}>{subtitle}</p>}
          </div>
          {!stopped && <PlaybackSource context={ready?.playbackContext} />}
          {(controls && ready || onBrowseFavorites) && <div className="sonos-card-actions">
            {controls && ready ? <PlaybackControls state={ready} pending={controls.pending} send={controls.send} onBrowseFavorites={browseInActions} />
              : onBrowseFavorites && <CompactFavoritesButton onClick={onBrowseFavorites} />}
          </div>}
          {controls && ready?.volume !== undefined && <GroupVolume volume={ready.volume} pending={controls.pending} send={controls.send} />}
          {controls?.error && <small className="sonos-card-error" role="alert">{controls.error}</small>}
        </div>
      </div>
    </Panel>
  );
}

const modulePivot = { x: .817, y: .24 };
const playerPivot = { x: .923, y: .215 };

function VinylCard({ state, controls, onOpen, onBrowseFavorites, deckOnly, sleeve }: CardProps & {
  onBrowseFavorites?: () => void; deckOnly?: boolean; sleeve?: ReturnType<typeof useSleeve>;
}) {
  const tonearmPivot = deckOnly ? playerPivot : modulePivot;
  // The stylus travels from the outer lead-in to the smooth runout around the label.
  const outerAngle = deckOnly ? 21 : 22;
  const innerAngle = deckOnly ? 44 : 41;
  const angleAt = (fraction: number) => outerAngle + (innerAngle - outerAngle) * fraction;
  const ready = state?.status === 'ready' ? state : undefined;
  const trackKey = ready?.trackKey;
  const playing = ready?.transport === 'PLAYING';
  const paused = ready?.transport === 'PAUSED_PLAYBACK';
  const progress = ready?.progress;
  const duration = progress?.duration ?? 0;
  const lastSeekSecond = Math.max(0, duration - Math.min(5, Math.max(1, Math.floor(duration / 20))));
  const elapsed = useContext(PlaybackElapsed);

  const [expanded, setExpanded] = useState(false);
  const controlId = useId();
  const mechanism = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: number; offset: number; angle: number; position: number; key: string; x: number; y: number; moved: boolean;
  } | null>(null);
  const [preview, setPreview] = useState<{ key: string; angle: number; position: number }>();
  const [armRest, setArmRest] = useState<{ key: string; awaitingPause: boolean }>();
  const [seekTarget, setSeekTarget] = useState<{ key: string; position: number; duration: number; source: typeof progress }>();
  useEffect(() => {
    if (!seekTarget || controls?.pending) return;
    const timeout = window.setTimeout(() => setSeekTarget(undefined), 8_000);
    return () => window.clearTimeout(timeout);
  }, [controls?.pending, seekTarget]);
  const targetSettled = seekTarget && (controls?.error || (trackKey && trackKey !== seekTarget.key)
    || (!controls?.pending && progress && progress !== seekTarget.source && ready?.transport !== 'TRANSITIONING'
      && Math.abs(progress.elapsed - seekTarget.position) <= 4));
  if (targetSettled) setSeekTarget(undefined);
  const target = targetSettled ? undefined : seekTarget;
  const seeking = !!preview && preview.key === trackKey;
  const position = seeking ? preview.position : target?.position ?? elapsed;
  const displayDuration = duration || target?.duration || 0;
  const fraction = displayDuration ? Math.min(1, position / displayDuration) : 0;
  const parked = ready ? ready.transport === 'STOPPED' || ready.transport === 'NO_MEDIA_PRESENT' : !deckOnly;
  const restEnded = armRest && (armRest.key !== trackKey || parked
    || (armRest.awaitingPause ? !!controls?.error : playing));
  const resting = !!armRest && !restEnded;
  if (restEnded) setArmRest(undefined);
  else if (armRest?.awaitingPause && paused) setArmRest({ ...armRest, awaitingPause: false });
  useEffect(() => {
    if (!armRest?.awaitingPause || controls?.pending) return;
    const timeout = window.setTimeout(() => setArmRest(undefined), 8_000);
    return () => window.clearTimeout(timeout);
  }, [armRest, controls?.pending]);
  // Sonos can replace the URI and refresh artwork independently of the reported song.
  const settled = playing || paused ? ready : undefined;
  const [record, setRecord] = useState(() => ({ id: 0, title: settled?.title, artwork: settled?.artwork,
    previous: undefined as { id: number; artwork?: string } | undefined }));
  const changingRecord = !!record.previous;
  const changingTrack = changingRecord || controls?.changingTrack || ready?.transport === 'TRANSITIONING';
  const canSeek = !!controls && !!trackKey && duration > 1 && (playing || paused) && !changingTrack;
  const draggingNeedle = seeking && canSeek;
  const armOnRecord = playing && !resting && !changingTrack;
  const armAngle = draggingNeedle ? preview.angle : armOnRecord ? angleAt(fraction) : 0;
  const needleValue = armAngle === 0 ? 'Arm rest' : `${clockTime(position)} of ${clockTime(displayDuration)}`;
  if (settled) {
    const { title, artwork } = settled;
    if (title && record.title && title !== record.title) {
      setRecord({ id: deckOnly ? record.id : record.id + 1, title, artwork,
        previous: deckOnly || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
          ? undefined : { id: record.id, artwork: record.artwork } });
    } else {
      const details = { title: title || record.title, artwork: artwork || record.artwork };
      if (details.title !== record.title || details.artwork !== record.artwork) {
        setRecord({ ...record, ...details });
      }
    }
  }
  useEffect(() => {
    if (!changingRecord) return;
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    function finishIfReduced() {
      if (motion?.matches) setRecord((current) => ({ ...current, previous: undefined }));
    }
    finishIfReduced();
    motion?.addEventListener('change', finishIfReduced);
    return () => motion?.removeEventListener('change', finishIfReduced);
  }, [changingRecord]);

  function pointerAngle(event: PointerEvent) {
    const box = mechanism.current!.getBoundingClientRect();
    return Math.atan2(box.left + box.width * tonearmPivot.x - event.clientX,
      event.clientY - box.top - box.height * tonearmPivot.y) * 180 / Math.PI;
  }

  function seek(seconds: number) {
    if (!canSeek || !controls || !trackKey || controls.pending) return;
    const position = Math.min(lastSeekSecond, Math.max(0, seconds));
    setArmRest(undefined);
    setSeekTarget({ key: trackKey, position, duration, source: progress });
    void controls.send({ seek: position, trackKey });
  }

  function parkArm() {
    if (!canSeek || !controls || !trackKey || controls.pending || resting) return;
    setSeekTarget(undefined);
    setArmRest({ key: trackKey, awaitingPause: playing });
    if (playing) void controls.send('Pause');
  }

  function endSeek(event: PointerEvent, commit: boolean) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    drag.current = null;
    setPreview(undefined);
    if (!commit || !active.moved || active.key !== trackKey) return;
    if (active.angle === 0) parkArm();
    else seek(active.position);
  }

  const label = sleeve?.art?.label ?? record.artwork ?? sleeve?.art?.front;
  const deck = (
    <div className="sonos-vinyl-deck" data-playing={armOnRecord} data-seeking={draggingNeedle} data-seek-pending={!!target}
      data-record-changing={changingRecord} data-track-changing={changingTrack} data-parked={parked}>
      {!deckOnly && <span className="sonos-wordmark" role="img" aria-label="Sonos" />}
      {sleeve?.album && <Sleeve sleeve={sleeve} />}
      <div className="sonos-vinyl-mechanism" ref={mechanism} style={{
        '--tonearm-x': `${tonearmPivot.x * 100}%`, '--tonearm-y': `${tonearmPivot.y * 100}%`,
      } as CSSProperties}>
        <div className="sonos-vinyl-platter">
          {record.previous && <div key={`out-${record.previous.id}`} className="sonos-vinyl-disc sonos-vinyl-out" aria-hidden="true"
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget) {
                setRecord((current) => current.id === record.id ? { ...current, previous: undefined } : current);
              }
            }}>
            <div className="sonos-vinyl-record">
              <div className="sonos-vinyl-rotation"><RecordLabel url={record.previous.artwork} /></div>
            </div>
          </div>}
          <div key={record.id} className={`sonos-vinyl-disc${record.previous ? ' sonos-vinyl-in' : ''}`}>
            <div className="sonos-vinyl-record">
              <div className="sonos-vinyl-rotation"><RecordLabel key={label} url={label} /></div>
            </div>
          </div>
        </div>
        <span className="sonos-vinyl-arm-base" aria-hidden="true" />
        <div className="sonos-vinyl-arm" style={{ '--needle-angle': `${armAngle}deg` } as CSSProperties}>
          <span className="sonos-vinyl-arm-shadow" aria-hidden="true" />
          <div className="sonos-vinyl-arm-lift">
            <button type="button" className="sonos-vinyl-needle" role="slider" aria-label="Seek track"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)}
              aria-valuetext={needleValue} aria-keyshortcuts="R"
              disabled={!canSeek || controls?.pending}
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0 || !trackKey || drag.current) return;
                drag.current = { id: event.pointerId, offset: armAngle - pointerAngle(event),
                  angle: armAngle, position, key: trackKey, x: event.clientX, y: event.clientY, moved: false };
                event.currentTarget.setPointerCapture(event.pointerId);
                setPreview({ key: trackKey, angle: armAngle, position });
              }}
              onPointerMove={(event) => {
                const active = drag.current;
                if (!active || active.id !== event.pointerId || active.key !== trackKey) return;
                if (!active.moved && Math.hypot(event.clientX - active.x, event.clientY - active.y) < 4) return;
                active.moved = true;
                const angle = pointerAngle(event) + active.offset;
                active.angle = angle <= outerAngle / 3 ? 0 : Math.min(angle, innerAngle);
                const fraction = Math.max(0, (active.angle - outerAngle) / (innerAngle - outerAngle));
                active.position = Math.min(lastSeekSecond, Math.round(fraction * duration));
                setPreview({ key: active.key, angle: active.angle, position: active.position });
              }}
              onPointerUp={(event) => endSeek(event, true)} onPointerCancel={(event) => endSeek(event, false)}
              onLostPointerCapture={(event) => endSeek(event, false)}
              onKeyDown={(event) => {
                if (event.key.toLowerCase() === 'r' && !event.altKey && !event.ctrlKey && !event.metaKey) {
                  event.preventDefault();
                  if (!event.repeat) parkArm();
                  return;
                }
                const steps: Partial<Record<string, number>> = { ArrowLeft: position - 5, ArrowDown: position - 5,
                  ArrowRight: position + 5, ArrowUp: position + 5, Home: 0, End: lastSeekSecond };
                const target = steps[event.key];
                if (target === undefined) return;
                event.preventDefault();
                seek(target);
              }} />
          </div>
        </div>
        {draggingNeedle && <output className="sonos-vinyl-position">{armAngle === 0 ? 'Arm rest' : clockTime(position)}</output>}
      </div>
      {!deckOnly && ready && controls && <Button variant="quiet" className="ui-module-trigger sonos-vinyl-reveal"
        aria-label={expanded ? 'Hide Sonos controls' : 'Show Sonos controls'} aria-expanded={expanded}
        aria-controls={controlId} onClick={() => setExpanded(!expanded)} />}
    </div>
  );
  if (deckOnly) return deck;
  return (
    <Panel as="article" className="module sonos-vinyl" aria-label="Sonos">
      {deck}
      <div className="sonos-vinyl-links">
        {onBrowseFavorites && <Button variant="quiet" shape="circle" aria-label="Browse Sonos Favorites" title="Browse Sonos Favorites"
          onClick={onBrowseFavorites}><LibraryBig size={19} aria-hidden="true" /></Button>}
        {onOpen && (expanded || !controls || !ready) && <Button variant="quiet" shape="circle" aria-label="Open Sonos app" title="Open Sonos app"
          onClick={onOpen}><ArrowUpRight size={20} aria-hidden="true" /></Button>}
      </div>
      <div className="sonos-vinyl-footer" data-expanded={expanded}>
        <div className="sonos-vinyl-copy">
          <h2 title={ready && playbackTitle(ready)}>{!state ? <Skeleton label="Connecting to Sonos" rows={1} /> : ready ? playbackTitle(ready) : state.status === 'disabled' ? 'Available on the configured wall' : 'Sonos unavailable'}</h2>
          {ready && playbackSubtitle(ready) && <p className="sonos-vinyl-artist" title={playbackSubtitle(ready)}>{playbackSubtitle(ready)}</p>}
          <PlaybackSource context={ready?.playbackContext} />
          {ready && <PlayingRooms rooms={ready.rooms} />}
        </div>
        <div id={controlId} className="sonos-vinyl-controls">
          {controls && ready && <>
            <PlaybackControls state={ready} pending={controls.pending} send={controls.send} collapsed={!expanded} />
            {expanded && ready.volume !== undefined && <GroupVolume volume={ready.volume} pending={controls.pending} send={controls.send} muteButton muted={ready.muted} />}
          </>}
        </div>
        {controls?.error && <small className="sonos-vinyl-error" role="alert">{controls.error}</small>}
      </div>
    </Panel>
  );
}

export function Sonos({ state, pending, changingTrack, error, send, favorites, roomControls, showSleeves = true }: SonosControls & {
  showSleeves?: boolean;
  state?: SonosState; favorites?: SonosFavoriteControls; roomControls?: SonosRoomControls;
}) {
  const ready = state?.status === 'ready' ? state : undefined;
  const stopped = ready?.transport === 'STOPPED' || ready?.transport === 'NO_MEDIA_PRESENT';
  const track = stopped ? undefined : ready;
  const notes = useRecordingNotes(track);
  const sleeve = useSleeve(track, notes, showSleeves);
  const [starting, setStarting] = useState<{ id: string; initial: SonosState | undefined; confirmed: boolean }>();
  const [startError, setStartError] = useState('');
  if (starting?.confirmed && state !== starting.initial && ready?.transport === 'PLAYING') setStarting(undefined);
  const waiting = !!starting?.confirmed;
  useEffect(() => {
    if (!waiting) return;
    const timeout = window.setTimeout(() => {
      setStarting(undefined);
      setStartError('Sonos did not start playback. Try again.');
    }, 15_000);
    return () => window.clearTimeout(timeout);
  }, [waiting]);

  async function playFavorite(id: string) {
    if (starting || !favorites) return;
    setStartError('');
    setStarting({ id, initial: state, confirmed: false });
    const played = await favorites.play(id);
    if (!played) setStartError('Sonos could not start this favorite. Try again.');
    setStarting((current) => current?.id === id && played ? { ...current, confirmed: true } : undefined);
  }

  return (
    <section className="sonos-app" aria-labelledby="sonos-heading">
      <PlaybackClock state={state}>
        <section className="sonos-player" aria-labelledby="sonos-now-heading">
          <SonosRooms roomControls={roomControls} current={ready?.system} roomCount={ready?.rooms.length}
            pending={pending} error={error} send={send} player={<>
              <div className="sonos-player-head">
                <h1 id="sonos-heading" aria-label="Sonos"><span className="sonos-wordmark" aria-hidden="true" /></h1>
                <div className="sonos-track">
                  <h2 id="sonos-now-heading">{ready ? stopped ? 'Nothing playing' : playbackTitle(ready) : 'Now playing'}</h2>
                  {ready ? <>
                    {!stopped && playbackSubtitle(ready) && <p>{playbackSubtitle(ready)}</p>}
                    {!stopped && <PlaybackSource context={ready.playbackContext} />}
                  </> : !state ? <Skeleton label="Connecting to Sonos" /> : <p role="status">Sonos is unavailable. Check that the speakers are on your home network.</p>}
                  {error && <p className="sonos-app-error" role="alert">{error}</p>}
                </div>
              </div>
              <VinylCard deckOnly sleeve={showSleeves ? sleeve : undefined} state={state} controls={{ pending, changingTrack, error, send }} />
            </>}>
            {ready && <>
              <PlaybackControls state={ready} pending={pending} send={send} />
              {ready.volume !== undefined && <GroupVolume volume={ready.volume} pending={pending} send={send} muted={ready.muted} />}
            </>}
          </SonosRooms>
        </section>
      </PlaybackClock>
      {sleeve.prepare && track && <SleeveDetails key={sleeve.key ?? track.trackKey ?? track.title} sleeve={sleeve} track={track} />}
      <div className="sonos-app-grid">
        <SonosQueue onDetails={sleeve.show} track={track} notes={notes} key={ready?.system?.selected ?? roomControls?.system?.selected} target={ready?.system?.selected}
          trackKey={ready?.trackKey} pending={pending} send={send} />
        {favorites && <Favorites crate list={favorites.list} library={favorites.library} pending={pending || !!starting} startingId={starting?.id} error={startError}
          onPlay={(favorite) => void playFavorite(favorite.id)} />}
      </div>
    </section>
  );
}
