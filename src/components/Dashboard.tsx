import { AppearanceControl } from '../ui/AppearanceControl';
import { Button } from '../ui/Controls';
import { Panel } from '../ui/Panel';
import { CircleHelp, EyeOff, RectangleHorizontal, RectangleVertical, SlidersHorizontal, Square } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import {
  moduleCatalog,
  moveModuleTo,
  nextModuleSize,
  sizeFromPull,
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

interface Props {
  configuration: DashboardConfiguration;
  calendar?: CalendarSnapshot;
  travel?: TravelEstimate | null;
  onChange: (configuration: DashboardConfiguration) => void;
  onHelp?: () => void;
  onLetterBoard?: () => void;
  onTodaySettings?: () => void;
  layoutStatus?: ReactNode;
  layoutLocked: boolean;
}

type Gesture = { source: ModuleId; x: number; y: number } & (
  | { kind: 'move' }
  | { kind: 'resize'; size: ModuleSize; card: DOMRect; gripX: number; gripY: number }
);

type DropPreview = ModuleDrop & { axis: 'horizontal' | 'vertical' };
const arrangeSizes = [
  { size: 'medium', label: 'Narrow', Icon: Square },
  { size: 'wide', label: 'Wide', Icon: RectangleHorizontal },
  { size: 'tall', label: 'Tall', Icon: RectangleVertical },
] as const;

function arrangeSize(size: ModuleSize) {
  return size === 'small' ? 'medium' : size;
}

type ResizePreview = {
  source: ModuleId;
  size: ModuleSize;
  left: number;
  top: number;
  width: number;
  height: number;
  gripX: number;
  gripY: number;
};

export function Dashboard({ configuration, calendar, travel, onChange, onHelp, onLetterBoard, onTodaySettings, layoutStatus, layoutLocked }: Props) {
  const [isArranging, setIsArranging] = useState(false);
  const [drag, setDrag] = useState<{ source: ModuleId; drop: DropPreview | null; x: number; y: number } | null>(null);
  const [resize, setResize] = useState<ResizePreview | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const modulePicker = useRef<HTMLElement>(null);
  const previousPositions = useRef(new Map<HTMLElement, DOMRect>());
  const resizeOnRelease = useRef<ModuleId | null>(null);
  const animations = useRef(new Map<HTMLElement, Animation>());

  function tiles() {
    return Array.from(grid.current?.querySelectorAll<HTMLElement>('[data-module-id]') ?? []);
  }

  function rememberPositions(resizedModule: ModuleId | null = null) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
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
    previousPositions.current.clear();
    resizeOnRelease.current = null;
  });

  function updateModule(id: ModuleId, changes: Partial<Pick<DashboardModule, 'enabled' | 'size'>>) {
    onChange({ ...configuration, modules: configuration.modules.map((module) => module.id === id ? { ...module, ...changes } : module) });
  }

  function targetAt({ clientX, clientY }: PointerEvent<HTMLElement>, source: ModuleId): DropPreview | null {
    const bounds = grid.current?.getBoundingClientRect();
    if (!bounds || clientX < bounds.left - 14 || clientX > bounds.right + 14
      || clientY < bounds.top - 14 || clientY > bounds.bottom + 14) return null;

    const closest = tiles().reduce<{ tile: HTMLElement; rect: DOMRect; distance: number } | null>((best, tile) => {
      const rect = tile.getBoundingClientRect();
      const distance = Math.hypot(
        Math.max(rect.left - clientX, clientX - rect.right, 0),
        Math.max(rect.top - clientY, clientY - rect.bottom, 0),
      );
      return !best || distance < best.distance ? { tile, rect, distance } : best;
    }, null);
    if (!closest || closest.tile.dataset.moduleId === source) return null;

    const { tile, rect } = closest;
    const axis = rect.width < bounds.width * 0.75 && clientY >= rect.top && clientY <= rect.bottom
      ? 'horizontal' : 'vertical';
    const before = axis === 'horizontal'
      ? clientX < rect.left + rect.width / 2
      : clientY < rect.top + rect.height / 2;
    return { target: tile.dataset.moduleId as ModuleId, side: before ? 'before' : 'after', axis };
  }

  function startGesture(event: PointerEvent<HTMLElement>, module: DashboardModule, kind: Gesture['kind']) {
    if (!event.isPrimary || event.button !== 0 || gesture.current) return;
    const origin = { source: module.id, x: event.clientX, y: event.clientY };
    if (kind === 'resize') {
      const card = event.currentTarget.closest('.module-content')?.getBoundingClientRect();
      if (!card) return;
      const handle = event.currentTarget.getBoundingClientRect();
      gesture.current = {
        ...origin,
        kind,
        size: module.size,
        card,
        gripX: handle.left + handle.width / 2,
        gripY: handle.top + handle.height / 2,
      };
    } else {
      gesture.current = { ...origin, kind };
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pullSize(event: PointerEvent<HTMLElement>, active: Extract<Gesture, { kind: 'resize' }>) {
    return sizeFromPull(active.size, event.clientX - active.x, event.clientY - active.y);
  }

  function moveGesture(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (!active || !(event.target as HTMLElement).hasPointerCapture(event.pointerId)) return;
    if (active.kind === 'resize') {
      const horizontal = event.clientX - active.x;
      const vertical = event.clientY - active.y;
      setResize({
        source: active.source,
        size: pullSize(event, active),
        left: active.card.left,
        top: active.card.top,
        width: Math.max(44, active.card.width + horizontal),
        height: Math.max(44, active.card.height + vertical),
        gripX: active.gripX + horizontal,
        gripY: active.gripY + vertical,
      });
      return;
    }
    const distance = Math.hypot(event.clientX - active.x, event.clientY - active.y);
    if (distance < 7 && !drag) return;
    setDrag({ source: active.source, drop: targetAt(event, active.source), x: event.clientX, y: event.clientY });
  }

  function clearGesture() {
    if (!gesture.current) return;
    gesture.current = null;
    setDrag(null);
    setResize(null);
  }

  function finishGesture(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (!active || !(event.target as HTMLElement).hasPointerCapture(event.pointerId)) return;
    if (active.kind === 'resize') {
      const size = pullSize(event, active);
      if (size !== active.size) {
        rememberPositions(active.source);
        updateModule(active.source, { size });
      }
    } else if (drag || Math.hypot(event.clientX - active.x, event.clientY - active.y) >= 7) {
      const drop = targetAt(event, active.source);
      const modules = configuration.modules;
      const reordered = drop ? moveModuleTo(modules, active.source, drop) : modules;
      if (reordered !== modules) {
        rememberPositions();
        onChange({ ...configuration, modules: reordered });
      }
    }
    clearGesture();
  }

  const hiddenModules = configuration.modules.filter((module) => !module.enabled);

  return (
    <Panel as="section" surface="frame" className={`wall-preview ${isArranging ? 'arranging' : ''}`} aria-label="Portrait wall display preview">
      {isArranging ? (
        <>
          <p className="arrange-hint">Drag cards to reorder. Tap a size to resize.</p>
          <Panel as="details" className="module-picker" inert={layoutLocked}>
            <summary ref={modulePicker}>Add modules{hiddenModules.length ? ` (${hiddenModules.length})` : ''}</summary>
            {hiddenModules.length ? (
              <ul>
                {hiddenModules.map((module) => (
                  <li key={module.id}>
                    <Button variant="soft" onClick={(event) => {
                      event.currentTarget.closest('details')?.querySelector('summary')?.focus();
                      rememberPositions();
                      updateModule(module.id, { enabled: true });
                    }}>Add {moduleCatalog[module.id].label}</Button>
                  </li>
                ))}
              </ul>
            ) : <p>All modules are on the dashboard.</p>}
          </Panel>
        </>
      ) : null}
      <ModuleGrid ref={grid} inert={layoutLocked} onPointerMove={moveGesture} onPointerUp={finishGesture} onLostPointerCapture={clearGesture}>
        {configuration.modules.filter((module) => module.enabled).map((module) => (
          <ModuleSlot
            size={module.size}
            data-module-id={module.id}
            data-dragging={drag?.source === module.id}
            data-resizing={resize?.source === module.id}
            data-drop={drag?.drop?.target === module.id ? `${drag.drop.axis}-${drag.drop.side}` : undefined}
            key={module.id}
          >
            <div className="module-content" onPointerDown={(event) => {
              if (isArranging && !(event.target as Element).closest('.module-actions')) {
                startGesture(event, module, 'move');
              }
            }}>
              <div inert={isArranging}>
                <DashboardModuleView
                  id={module.id}
                  data={module.id === 'agenda' && calendar ? { agenda: calendar.data, calendars: calendar.calendars, travel } : undefined}
                  preferences={configuration.regionalPreferences}
                  moduleSettings={configuration.moduleSettings}
                />
              </div>
              {isArranging ? (
                <Panel surface="overlay" className="module-actions">
                  <div className="module-size-group" role="group" aria-label={`${moduleCatalog[module.id].label} size`}>
                    {arrangeSizes.map(({ size, label, Icon }) => (
                      <Button key={size} variant="quiet"
                        aria-label={label}
                        title={label}
                        aria-pressed={arrangeSize(resize?.source === module.id ? resize.size : module.size) === size}
                        onClick={() => {
                          if (arrangeSize(module.size) === size) return;
                          rememberPositions(module.id);
                          updateModule(module.id, { size });
                        }}>
                        <Icon size={19} aria-hidden="true" />
                      </Button>
                    ))}
                  </div>
                  <div className="module-icon-actions">
                    <Button
                      variant="quiet"
                      className="hide-module"
                      aria-label={`Hide ${moduleCatalog[module.id].label}`}
                      title={`Hide ${moduleCatalog[module.id].label}`}
                      onClick={() => {
                        modulePicker.current?.focus();
                        rememberPositions();
                        updateModule(module.id, { enabled: false });
                      }}
                    ><EyeOff size={19} aria-hidden="true" /></Button>
                    <Button
                      variant="quiet"
                      className="resize-handle"
                      aria-label={`Resize ${moduleCatalog[module.id].label}, currently ${module.size}`}
                      onPointerDown={(event) => startGesture(event, module, 'resize')}
                      onClick={(event) => {
                        if (event.detail !== 0) return;
                        rememberPositions(module.id);
                        updateModule(module.id, { size: nextModuleSize(module.size) });
                      }}
                    ><span aria-hidden="true" /></Button>
                  </div>
                </Panel>
              ) : null}
            </div>
          </ModuleSlot>
        ))}
      </ModuleGrid>
      {resize ? (
        <div className="resize-preview" aria-hidden="true">
          <div className="resize-outline" style={{
            left: resize.left, top: resize.top, width: resize.width, height: resize.height,
          }} />
          <div className="resize-grip-preview" style={{ left: resize.gripX, top: resize.gripY }}><span /></div>
        </div>
      ) : null}
      {drag ? (
        <div className="drag-preview" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
          {moduleCatalog[drag.source].label}
          {drag.drop ? <small>{drag.drop.side === 'before' ? 'Before' : 'After'} {moduleCatalog[drag.drop.target].label}</small> : null}
        </div>
      ) : null}
      <Panel surface="overlay" className="wall-menu">
        {layoutStatus}
        <nav className="wall-menu-controls" aria-label="Dashboard menu">
          <div className="wall-menu-actions">
            <Button variant={isArranging ? 'soft' : 'quiet'} disabled={layoutLocked}
              onClick={() => { clearGesture(); setIsArranging(!isArranging); }}>
              <SlidersHorizontal aria-hidden="true" size={17} />
              {isArranging ? 'Done' : 'Arrange'}
            </Button>
            {isArranging && onTodaySettings ? (
              <Button variant="quiet" disabled={layoutLocked} onClick={onTodaySettings}>Today settings</Button>
            ) : null}
            {onHelp ? <Button variant="quiet" onClick={onHelp}><CircleHelp aria-hidden="true" size={17} />Help</Button> : null}
            {onLetterBoard ? <Button variant="quiet" onClick={onLetterBoard}>Letter board</Button> : null}
          </div>
          {onHelp ? <AppearanceControl /> : null}
        </nav>
      </Panel>
    </Panel>
  );
}
