import { useWallPageActive } from '../lib/wallPageActivity';
import { DashboardPet } from './DashboardPet';
import { useDashboardSnapshot } from '../lib/useDashboardSnapshot';
import type { MealPlan } from '../modules/meals/plan';
import type { DoorControls, HomeControls, HomeSnapshot, ThermostatHistory } from '../modules/home/types';
import { defaultArrangeHoldMs } from '../domain/uiConfig';
import type { SonosControls, SonosFavoriteControls, SonosState } from '../modules/sonos/types';
import { Button } from '../ui/Controls';
import { Panel } from '../ui/Panel';
import { BookOpen, CalendarDays, Check, Clock, CloudSun, EyeOff, House, Images, Music2, Timer, Utensils } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  moduleCatalog,
  moveModuleTo,
  type DashboardConfiguration,
  type DashboardModule,
  type ModuleId,
  type ModuleDrop,
  type ModuleSize,
} from '../domain/dashboard';
import type { TravelEstimate } from '../modules/today/travel';
import type { CalendarSnapshot } from '../modules/today/events';
import { DashboardModuleView } from './DashboardModuleView';
import { ModuleGrid, ModuleSlot } from './ModuleLayout';
import type { WeatherData } from '../modules/weather/forecast';

interface Props {
  prepareBriefing?: boolean;
  weather?: WeatherData;
  configuration: DashboardConfiguration;
  calendar?: CalendarSnapshot;
  countdown?: CalendarSnapshot;
  photo?: string | null;
  onOpenPhotos?: () => void;
  meals?: MealPlan;
  home?: HomeSnapshot;
  thermostatHistory?: ThermostatHistory | null;
  homeControls?: HomeControls;
  frontDoor?: Pick<DoorControls, 'status' | 'open'>;
  onOpenHome?: () => void;
  travel?: TravelEstimate | null;
  onChange: (configuration: DashboardConfiguration) => void;
  onOpenWeather?: () => void;
  onOpenCalendar?: () => void;
  onOpenSonos?: () => void;
  sonos?: SonosState;
  sonosControls?: SonosControls;
  sonosFavorites?: SonosFavoriteControls;
  layoutLocked: boolean;
  status?: ReactNode;
  onArrangeChange?: (active: boolean) => void;
  renderTrayActions?: (onFinish: () => void) => ReactNode;
  wall?: boolean;
  arrangeHoldMs?: number;
  overlayHost?: HTMLElement | null;
}

type Gesture = { pointer: number; source: ModuleId; x: number; y: number; kind: 'move' | 'add' };

type DropPreview = ModuleDrop & { axis: 'horizontal' | 'vertical' };
const moduleIcons = { clock: Clock, weather: CloudSun, 'time-weather': CloudSun, agenda: CalendarDays, home: House, countdown: Timer, sonos: Music2, photos: Images, meals: Utensils, word: BookOpen };
const arrangeSizes = [
  { size: 'medium', label: 'Narrow' },
  { size: 'wide', label: 'Wide' },
  { size: 'tall', label: 'Tall' },
] as const;

function arrangeSize(size: ModuleSize) {
  return size === 'small' ? 'medium' : size;
}

export function Dashboard({ prepareBriefing, configuration, photo, onOpenPhotos, meals, calendar, countdown, travel, weather, home, thermostatHistory, homeControls, frontDoor, onOpenHome, onChange, onOpenWeather, onOpenCalendar, onOpenSonos, sonos, sonosControls, sonosFavorites, layoutLocked, status, onArrangeChange, renderTrayActions, wall, arrangeHoldMs = defaultArrangeHoldMs, overlayHost }: Props) {
  const active = useWallPageActive();
  const devices = useDashboardSnapshot(home, 30 * 60_000);
  const playback = useDashboardSnapshot(sonos, 5 * 60_000);
  const favorites = useDashboardSnapshot(sonos?.status === 'disabled' ? undefined : sonosFavorites?.list, 30 * 60_000);
  const stale: Partial<Record<ModuleId, boolean>> = {
    home: devices !== home,
    sonos: playback !== sonos || (!!favorites && favorites !== sonosFavorites?.list),
    weather: weather?.forecastStale,
    'time-weather': weather?.forecastStale,
  };
  const [isArranging, setIsArranging] = useState(false);
  const suppressAddClick = useRef(false);
  const placedModule = useRef<ModuleId | null>(null);
  const [drag, setDrag] = useState<{ source: ModuleId; drop: DropPreview | null; order?: DashboardModule[]; x: number; y: number } | null>(null);
  const dragPreview = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const arrangeHold = useRef<{ pointer: number; cancel: () => void } | null>(null);
  const ignoreHoldClick = useRef(false);
  const keyboardOrigin = useRef<HTMLElement | null>(null);

  useEffect(() => () => {
    arrangeHold.current?.cancel();
  }, [layoutLocked]);
  const grid = useRef<HTMLDivElement>(null);
  const modulePicker = useRef<HTMLDivElement>(null);
  const previousPositions = useRef(new Map<HTMLElement, DOMRect>());
  const resizeOnRelease = useRef<ModuleId | null>(null);
  const animations = useRef(new Map<HTMLElement, Animation>());

  function tiles() {
    return Array.from(grid.current?.querySelectorAll<HTMLElement>('[data-module-id]') ?? []);
  }

  function rememberPositions(resizedModule: ModuleId | null = null) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    previousPositions.current = new Map(tiles().map((tile) => [tile, tile.getBoundingClientRect()]));
    resizeOnRelease.current = resizedModule;
  }

  useLayoutEffect(() => {
    for (const [tile, before] of previousPositions.current) {
      animations.current.get(tile)?.cancel();
      if (!tile.isConnected) continue;
      const after = tile.getBoundingClientRect();
      const offsetX = before.left - after.left;
      const offsetY = before.top - after.top;
      const resized = tile.dataset.moduleId === resizeOnRelease.current;
      const scaleX = resized ? before.width / after.width : 1;
      const scaleY = resized ? before.height / after.height : 1;
      if (Math.abs(offsetX) + Math.abs(offsetY) < 1 && scaleX === 1 && scaleY === 1) continue;
      const animation = tile.animate(
        [
          { transform: `translate(${offsetX}px, ${offsetY}px) scale(${scaleX}, ${scaleY})`, transformOrigin: 'top left' },
          { transform: 'none', transformOrigin: 'top left' },
        ],
        { duration: 180, easing: 'cubic-bezier(.2,.7,.3,1)' },
      );
      animations.current.set(tile, animation);
      animation.onfinish = () => animations.current.delete(tile);
    }
    if (placedModule.current) {
      const placed = tiles().find((tile) => tile.dataset.moduleId === placedModule.current);
      if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        placed?.animate?.([{ opacity: 0.5, scale: 0.94 }, { opacity: 1, scale: 1 }],
          { duration: 220, easing: 'cubic-bezier(.2,.7,.3,1)' });
      }
      placedModule.current = null;
    }
    previousPositions.current.clear();
    resizeOnRelease.current = null;
  });

  function updateModule(id: ModuleId, changes: Partial<Pick<DashboardModule, 'enabled' | 'size'>>) {
    onChange({ ...configuration, modules: configuration.modules.map((module) => module.id === id ? { ...module, ...changes } : module) });
  }

  function targetAt({ clientX, clientY }: PointerEvent<HTMLElement>, source: ModuleId): DropPreview | null | undefined {
    const bounds = grid.current?.getBoundingClientRect();
    if (!bounds || clientX < bounds.left - 14 || clientX > bounds.right + 14
      || clientY < bounds.top - 14 || clientY > bounds.bottom + 14) return null;

    const closest = tiles().reduce<{ tile: HTMLElement; rect: DOMRect; distance: number } | null>((best, tile) => {
      // Use each slot's layout position while the existing cards animate into it.
      const rect = new DOMRect(bounds.left + tile.offsetLeft, bounds.top + tile.offsetTop,
        tile.offsetWidth, tile.offsetHeight);
      const distance = Math.hypot(
        Math.max(rect.left - clientX, clientX - rect.right, 0),
        Math.max(rect.top - clientY, clientY - rect.bottom, 0),
      );
      return !best || distance < best.distance ? { tile, rect, distance } : best;
    }, null);
    if (!closest || closest.tile.dataset.moduleId === source) return;

    const { tile, rect } = closest;
    const axis = rect.width < bounds.width * 0.75 && clientY >= rect.top && clientY <= rect.bottom
      ? 'horizontal' : 'vertical';
    const before = axis === 'horizontal'
      ? clientX < rect.left + rect.width / 2
      : clientY < rect.top + rect.height / 2;
    return { target: tile.dataset.moduleId as ModuleId, side: before ? 'before' : 'after', axis };
  }

  function startGesture(event: PointerEvent<HTMLElement>, module: DashboardModule, kind: Gesture['kind']) {
    if (event.button !== 0 || gesture.current) return;
    if (kind === 'add') suppressAddClick.current = false;
    gesture.current = { pointer: event.pointerId, source: module.id, x: event.clientX, y: event.clientY, kind };
    // The source card can move in the DOM during preview, so capture on the stable grid.
    const capture = kind === 'move' ? grid.current : event.currentTarget;
    capture?.setPointerCapture(event.pointerId);
  }

  function moveGesture(event: PointerEvent<HTMLElement>) {
    const active = gesture.current;
    if (active?.pointer !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - active.x, event.clientY - active.y);
    if (distance < 7 && !drag) return;
    const target = targetAt(event, active.source);
    let order = drag?.order ?? configuration.modules;
    let drop = target ?? null;
    if (active.kind === 'add') {
      suppressAddClick.current = true;
    } else {
      const next = target ? moveModuleTo(order, active.source, target)
        : target === null ? configuration.modules : order;
      if (next !== order) rememberPositions();
      if (next === order && target !== null) drop = drag?.drop ?? null;
      order = next;
    }
    // Keep pointer motion off the React render path between slot changes.
    dragPreview.current?.style.setProperty('--drag-x', `${event.clientX}px`);
    dragPreview.current?.style.setProperty('--drag-y', `${event.clientY}px`);
    if (drag && drag.order === order && drag.drop?.target === drop?.target
      && drag.drop?.side === drop?.side && drag.drop?.axis === drop?.axis) return;
    setDrag({ source: active.source, drop, order, x: event.clientX, y: event.clientY });
  }

  function clearGesture(event?: PointerEvent<HTMLElement>) {
    if (!gesture.current || (event && gesture.current.pointer !== event.pointerId)) return;
    gesture.current = null;
    if (drag?.order && drag.order !== configuration.modules) rememberPositions();
    setDrag(null);
  }

  function addModule(id: ModuleId, drop?: ModuleDrop | null) {
    rememberPositions();
    placedModule.current = id;
    if (!drop && configuration.modules.some((module) => module.id === id && module.enabled)) {
      requestAnimationFrame(() => modulePicker.current?.focus({ preventScroll: true }));
      return;
    }
    const enabled = configuration.modules.map((module) => module.id === id ? { ...module, enabled: true } : module);
    onChange({ ...configuration, modules: drop ? moveModuleTo(enabled, id, drop) : enabled });
    requestAnimationFrame(() => modulePicker.current?.focus({ preventScroll: true }));
  }

  function finishGesture(event: PointerEvent<HTMLElement>) {
    const active = gesture.current;
    if (active?.pointer !== event.pointerId) return;
    if (active.kind === 'add') {
      if (suppressAddClick.current || Math.hypot(event.clientX - active.x, event.clientY - active.y) >= 7) {
        suppressAddClick.current = true;
        const drop = targetAt(event, active.source);
        const hit = document.elementFromPoint(event.clientX, event.clientY);
        const onTray = hit?.closest('.dashboard-edit-overlay');
        if (!onTray && (drop || hit?.closest('.dashboard-empty-drop'))) addModule(active.source, drop);
      }
    } else if (drag || Math.hypot(event.clientX - active.x, event.clientY - active.y) >= 7) {
      const target = targetAt(event, active.source);
      const modules = configuration.modules;
      const preview = drag?.order;
      const reordered = target === null ? modules
        : preview ?? (target ? moveModuleTo(modules, active.source, target) : modules);
      if (reordered.some(({ id }, index) => id !== modules[index].id)) {
        if (reordered !== preview) rememberPositions();
        onChange({ ...configuration, modules: reordered });
      }
    }
    clearGesture();
  }

  function enterArrange() {
    setIsArranging(true);
    onArrangeChange?.(true);
  }

  function finishArrange() {
    clearGesture();
    setIsArranging(false);
    onArrangeChange?.(false);
    const target = keyboardOrigin.current;
    if (target) requestAnimationFrame(() => target.focus({ preventScroll: true }));
    keyboardOrigin.current = null;
  }

  function cancelArrangeHold(pointer?: number) {
    const hold = arrangeHold.current;
    if (!hold || (pointer !== undefined && hold.pointer !== pointer)) return;
    hold.cancel();
  }

  function startArrangeHold(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    ignoreHoldClick.current = false;
    const target = event.target as HTMLElement;
    if (isArranging || layoutLocked || arrangeHold.current
      || (!target.closest('.module-content') && !target.closest('.dashboard-empty'))) return;
    if (target.closest('input, select, textarea, [contenteditable], [role="slider"], .sonos-favorites-gallery, .sonos-favorites-pagination')) return;

    const { pointerId, clientX, clientY } = event;
    // Drag scrolling consumes moves at document capture, before React sees them.
    function watchMovement(move: globalThis.PointerEvent) {
      if (move.pointerId === pointerId && Math.hypot(move.clientX - clientX, move.clientY - clientY) >= 8) {
        cancelArrangeHold(pointerId);
      }
    }
    function cancel() {
      window.removeEventListener('pointermove', watchMovement, true);
      window.clearTimeout(timer);
      arrangeHold.current = null;
    }
    const timer = window.setTimeout(() => {
      cancel();
      ignoreHoldClick.current = true;
      enterArrange();
    }, arrangeHoldMs);
    arrangeHold.current = { pointer: pointerId, cancel };
    window.addEventListener('pointermove', watchMovement, true);
  }

  const visibleModules = (drag?.order ?? configuration.modules).filter((module) => module.enabled);
  const shown = (id: ModuleId) => visibleModules.some(module => module.id === id);
  const DragIcon = drag ? moduleIcons[drag.source] : undefined;
  const hiddenModules = configuration.modules.filter((module) => !module.enabled);
  const overlay = isArranging ? (renderTrayActions ? 'status' : 'tray') : status ? 'status' : undefined;
  // The page can transform during app switches. Keep fixed controls in wall coordinates.
  const aboveSlide = (content: ReactNode) => overlayHost ? createPortal(content, overlayHost) : content;

  return (
    <Panel as="section" surface="frame" className={`wall-preview ${isArranging ? 'arranging' : ''}`} aria-label="Portrait wall display preview" data-edit-overlay={overlay}
      onPointerDownCapture={startArrangeHold}
      onScrollCapture={() => cancelArrangeHold()}
      onPointerMove={moveGesture} onPointerUp={finishGesture} onLostPointerCapture={clearGesture}
      onPointerCancel={clearGesture}
      onPointerUpCapture={(event) => cancelArrangeHold(event.pointerId)}
      onPointerCancelCapture={(event) => cancelArrangeHold(event.pointerId)}
      onPointerLeave={(event) => cancelArrangeHold(event.pointerId)}
      onClickCapture={(event) => {
        if (!ignoreHoldClick.current || !event.detail) return;
        ignoreHoldClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
      onContextMenu={(event) => {
        if (arrangeHold.current || ignoreHoldClick.current) event.preventDefault();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'F2' || isArranging || layoutLocked
          || !(event.target as HTMLElement).closest('.module-content, .dashboard-empty')) return;
        event.preventDefault();
        keyboardOrigin.current = event.target as HTMLElement;
        enterArrange();
        requestAnimationFrame(() => modulePicker.current?.focus());
      }}>
      {!isArranging && !visibleModules.length && (
        <p className="dashboard-empty" tabIndex={layoutLocked ? undefined : 0} aria-keyshortcuts="F2">
          Press and hold to add modules.
        </p>
      )}
      {isArranging && !visibleModules.length && <div className="dashboard-empty-drop">Drop a module here</div>}
      <ModuleGrid ref={grid} inert={layoutLocked}>
        {visibleModules.map((module) => (
          <ModuleSlot
            size={module.size}
            data-module-id={module.id}
            data-dragging={drag?.source === module.id}
            data-drop={gesture.current?.kind === 'add' && drag?.drop?.target === module.id ? `${drag.drop.axis}-${drag.drop.side}` : undefined}
            key={module.id}
          >
            <div className="module-content" tabIndex={isArranging || layoutLocked ? undefined : 0}
              aria-keyshortcuts={isArranging ? undefined : 'F2'} onPointerDown={(event) => {
              if (isArranging && !(event.target as Element).closest('.module-actions')) {
                startGesture(event, module, 'move');
              }
            }}>
              <div inert={isArranging}>
                <DashboardModuleView
                  id={module.id}
                  size={module.size}
                  homeControls={stale.home ? undefined : homeControls}
                  onOpenPhotos={onOpenPhotos}
                  onOpenHome={onOpenHome} frontDoor={frontDoor}
                  onOpenWeather={onOpenWeather}
                  onOpenCalendar={onOpenCalendar}
                  onOpenSonos={onOpenSonos}
                  sonosControls={playback !== sonos ? undefined : sonosControls}
                  sonosFavorites={sonosFavorites && { ...sonosFavorites, list: favorites }}
                  data={module.id === 'weather' || module.id === 'time-weather' ? { weather }
                    : module.id === 'photos' ? { photo }
                    : module.id === 'meals' ? { meals }
                    : module.id === 'sonos' ? { sonos: playback } : module.id === 'home' ? { home: devices, thermostatHistory }
                    : module.id === 'countdown' && countdown ? { agenda: countdown.data, refreshFailed: countdown.refreshFailed,
                      calendars: countdown.calendars, upcoming: countdown.upcoming }
                    : module.id === 'agenda' && calendar ? { agenda: calendar.data, refreshFailed: calendar.refreshFailed,
                      calendars: calendar.calendars, travel, week: calendar.week } : undefined}
                  preferences={configuration.regionalPreferences}
                  moduleSettings={configuration.moduleSettings}
                />
                {stale[module.id] && <small className="module-stale" role="status">May be out of date</small>}
              </div>
              {isArranging ? (
                <Panel surface="overlay" className="module-actions">
                  <div className="module-size-group" role="group" aria-label={`${moduleCatalog[module.id].label} size`}>
                    {arrangeSizes.map(({ size, label }) => (
                      <Button key={size} variant="secondary"
                        aria-pressed={arrangeSize(module.size) === size}
                        onClick={() => {
                          if (arrangeSize(module.size) === size) return;
                          rememberPositions(module.id);
                          updateModule(module.id, { size });
                        }}>
                        {label}
                      </Button>
                    ))}
                  </div>
                  <div className="module-icon-actions">
                    <Button
                      variant="quiet"
                      shape="circle"
                      className="hide-module"
                      aria-label={`Hide ${moduleCatalog[module.id].label}`}
                      title={`Hide ${moduleCatalog[module.id].label}`}
                      onClick={() => {
                        modulePicker.current?.focus();
                        rememberPositions();
                        updateModule(module.id, { enabled: false });
                      }}
                    ><EyeOff size={19} aria-hidden="true" /></Button>
                  </div>
                </Panel>
              ) : null}
            </div>
          </ModuleSlot>
        ))}
      </ModuleGrid>
      {active && !overlay && aboveSlide(
        <DashboardPet prepareBriefing={prepareBriefing} onOpenWeather={onOpenWeather} onOpenCalendar={onOpenCalendar}
          preferences={configuration.regionalPreferences} meals={shown('meals') ? meals : undefined} settings={configuration.moduleSettings?.agenda}
          calendar={shown('agenda') ? calendar : undefined} travel={travel}
          countdown={shown('countdown') ? countdown : undefined}
          weather={shown('weather') || shown('time-weather') ? weather : undefined}
          sonos={shown('sonos') ? sonos : undefined} />
      )}
      {drag ? aboveSlide(
        <div ref={dragPreview} className="drag-preview" style={{ '--drag-x': `${drag.x}px`, '--drag-y': `${drag.y}px` } as CSSProperties} aria-hidden="true">
          {DragIcon && <DragIcon size={20} />}
          <span className="drag-preview-label">{moduleCatalog[drag.source].label}</span>
          {drag.drop && gesture.current?.kind === 'add' && (
            <small>{drag.drop.side === 'before' ? 'Before' : 'After'} {moduleCatalog[drag.drop.target].label}</small>
          )}
        </div>
      ) : null}
      {overlay && aboveSlide(<div className={wall ? 'dashboard-edit-overlay wall-edit-overlay' : 'dashboard-edit-overlay'}>
        {!isArranging && status}
        {isArranging && (
          <Panel surface="overlay" className="dashboard-module-tray" role="group" aria-label="Module Tray">
            <div className="dashboard-module-tray-icons" ref={modulePicker} tabIndex={-1} aria-label="Available modules">
              {hiddenModules.map((module) => {
                const Icon = moduleIcons[module.id];
                return <Button key={module.id} variant="quiet" disabled={layoutLocked}
                  className={drag?.source === module.id ? 'module-tray-dragging' : undefined}
                  aria-label={`Add ${moduleCatalog[module.id].label}`}
                  onPointerDown={(event) => startGesture(event, module, 'add')}
                  onClick={(event) => {
                    if (event.detail && suppressAddClick.current) return;
                    addModule(module.id);
                  }}>
                  <Icon size={23} aria-hidden="true" />
                  <span>{moduleCatalog[module.id].label}</span>
                </Button>;
              })}
              {!hiddenModules.length && <span>All modules added</span>}
            </div>
            {renderTrayActions ? renderTrayActions(finishArrange) : (
              <div className="dashboard-actions">
                <Button variant="soft" onClick={finishArrange}><Check aria-hidden="true" size={17} /> Done</Button>
              </div>
            )}
          </Panel>
        )}
      </div>)}
    </Panel>
  );
}
