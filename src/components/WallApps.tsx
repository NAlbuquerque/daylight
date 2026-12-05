import useEmblaCarousel from 'embla-carousel-react';
import { ArrowLeft, CalendarDays, CloudSun, House, LayoutDashboard, Music2, Settings, Type } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type Ref } from 'react';
import { Button } from '../ui/Controls';
import { scrollTargets } from '../ui/dragScroll';
import { Panel } from '../ui/Panel';
import { useAppTrayOrder } from './useAppTrayOrder';
import { WallPageActivity } from '../lib/wallPageActivity';
import './wall-apps.css';

const apps = [
  { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { id: 'letter-board', label: 'Letter Board', Icon: Type },
  { id: 'weather', label: 'Weather', Icon: CloudSun },
  { id: 'calendar', label: 'Calendar', Icon: CalendarDays },
  { id: 'sonos', label: 'Sonos', Icon: Music2 },
  { id: 'home', label: 'Home', Icon: House },
] as const;
export type WallApp = (typeof apps)[number]['id'];
const defaultOrder = apps.map(({ id }) => id);

function DashboardShortcut({ onBack }: { onBack: () => void }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timeout = window.setTimeout(() => setVisible(false), 10_000);
    return () => window.clearTimeout(timeout);
  }, []);

  return visible ? (
    <Button className="wall-dashboard-shortcut" aria-label="Back to Dashboard" onClick={onBack}>
      <ArrowLeft size={18} aria-hidden="true" />
      <LayoutDashboard size={23} aria-hidden="true" />
    </Button>
  ) : null;
}

function allowAppDrag(root: HTMLElement, event: MouseEvent | TouchEvent) {
  const target = event.target;
  return target instanceof Element
    && !target.closest('input, select, textarea, label, summary, [contenteditable], [role="slider"], [data-wall-swipe="local"], .calendar-filters, .size-wide .weather-window')
    && !scrollTargets(target).horizontal
    && !root.querySelector('.wall-app-page[data-position="active"] :is(.arranging, [data-editing="true"], dialog[open])');
}

export function WallApps({ active, onSwitch, onSettings, dashboard, letterBoard, weather, calendar, sonos, home, status, keepDockOpen, trayEdge = 'top', overlayRef }: {
  trayEdge?: 'top' | 'bottom';
  active: WallApp;
  onSwitch: (app: WallApp) => void;
  onSettings: () => void;
  dashboard: ReactNode;
  letterBoard: ReactNode;
  weather?: ReactNode;
  calendar?: ReactNode;
  sonos?: ReactNode;
  home?: ReactNode;
  status?: ReactNode;
  keepDockOpen: boolean;
  overlayRef?: Ref<HTMLDivElement>;
}) {
  const [dockOpen, setDockOpen] = useState(true);
  const [dockActivity, setDockActivity] = useState(0);
  const dock = useRef<HTMLDivElement>(null);
  const lip = useRef<HTMLButtonElement>(null);
  const dockSwipe = useRef<{ pointer: number; x: number; y: number; action: 'hide' | 'show'; dragging: boolean } | null>(null);
  const ignoreLipClick = useRef(false);
  const tray = useAppTrayOrder(defaultOrder);
  const expanded = dockOpen || keepDockOpen;
  const inward = trayEdge === 'top' ? 1 : -1;

  const hideDock = useCallback((restoreFocus = true) => {
    const focused = restoreFocus && dock.current?.contains(document.activeElement);
    setDockOpen(false);
    if (focused) requestAnimationFrame(() => lip.current?.focus({ preventScroll: true }));
  }, []);

  useEffect(() => {
    if (!expanded || keepDockOpen || tray.dragging) return;
    const timeout = window.setTimeout(hideDock, 10_000);
    return () => window.clearTimeout(timeout);
  }, [dockActivity, expanded, hideDock, keepDockOpen, tray.dragging]);

  function resetDockTimeout() {
    setDockOpen(true);
    setDockActivity((activity) => activity + 1);
  }

  function startDockSwipe(event: PointerEvent<HTMLElement>, action: 'hide' | 'show') {
    if (action === 'hide') resetDockTimeout();
    else ignoreLipClick.current = false;
    if (!event.isPrimary || event.button !== 0 || keepDockOpen || dockSwipe.current) return;
    dockSwipe.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, action, dragging: false };
  }

  function moveDockSwipe(event: PointerEvent<HTMLElement>) {
    if (tray.move(event)) return;
    const swipe = dockSwipe.current;
    if (!swipe || swipe.pointer !== event.pointerId) return;
    const direction = swipe.action === 'show' ? inward : -inward;
    const distance = (event.clientY - swipe.y) * direction;
    const across = Math.abs(event.clientX - swipe.x);
    const target = event.currentTarget;
    if (!swipe.dragging) {
      if (distance < 8 || distance < across) return;
      swipe.dragging = true;
      target.setPointerCapture(event.pointerId);
      target.dataset.dragging = 'true';
      if (swipe.action === 'show') ignoreLipClick.current = true;
    }
    target.style.setProperty('--dock-swipe', `${Math.max(0, Math.min(28, distance)) * direction}px`);
  }

  function finishDockSwipe(event: PointerEvent<HTMLElement>, canceled = false) {
    const swipe = dockSwipe.current;
    if (!swipe || swipe.pointer !== event.pointerId) return;
    dockSwipe.current = null;
    delete event.currentTarget.dataset.dragging;
    event.currentTarget.style.removeProperty('--dock-swipe');
    const direction = swipe.action === 'show' ? inward : -inward;
    const distance = (event.clientY - swipe.y) * direction;
    if (canceled || keepDockOpen || !swipe.dragging || distance < 26) return;
    if (swipe.action === 'hide') hideDock();
    else resetDockTimeout();
  }

  const dockSwipeHandlers = {
    onPointerMove: moveDockSwipe,
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      if (tray.finish(event.pointerId)) resetDockTimeout();
      finishDockSwipe(event);
    },
    onPointerCancel: (event: PointerEvent<HTMLElement>) => {
      tray.finish(event.pointerId, true);
      finishDockSwipe(event, true);
    },
    onPointerLeave: (event: PointerEvent<HTMLElement>) => {
      if (!tray.dragging) tray.finish(event.pointerId, true);
      if (!dockSwipe.current?.dragging) finishDockSwipe(event, true);
    },
    onLostPointerCapture: (event: PointerEvent<HTMLElement>) => {
      if (event.target === tray.row.current) tray.finish(event.pointerId, true);
      if (event.target === event.currentTarget) finishDockSwipe(event, true);
    },
  };

  const pages = { dashboard, 'letter-board': letterBoard, weather, calendar, sonos, home };
  const available = tray.order.flatMap((id) => {
    const app = apps.find((entry) => entry.id === id);
    return app && pages[id] != null ? [app] : [];
  });
  const activeIndex = available.findIndex(({ id }) => id === active);

  const appOrder = available.map(({ id }) => id).join(' ');
  const previousOrder = useRef(appOrder);
  const initialIndex = useRef(Math.max(0, activeIndex));
  const [viewportRef, carousel] = useEmblaCarousel({
    align: 'start',
    containScroll: false,
    startIndex: initialIndex.current,
    watchSlides: false,
    watchFocus: false,
    watchDrag: (api, event) => allowAppDrag(api.rootNode(), event),
    breakpoints: { '(prefers-reduced-motion: reduce)': { duration: 0 } },
  });

  useLayoutEffect(() => {
    if (!carousel || activeIndex < 0) return;
    if (previousOrder.current !== appOrder) {
      previousOrder.current = appOrder;
      carousel.reInit({ startIndex: activeIndex });
    } else if (carousel.selectedScrollSnap() !== activeIndex) {
      carousel.scrollTo(activeIndex);
    }
    const select = () => {
      const next = available[carousel.selectedScrollSnap()];
      if (next && next.id !== active) onSwitch(next.id);
    };
    carousel.on('select', select);
    return () => { carousel.off('select', select); };
  }, [carousel, activeIndex, active, appOrder, available, onSwitch]);

  return (
    <main className="app wall-view wall-app-shell">
      <section ref={viewportRef} className="wall-app-viewport" aria-label="App Canvas"
        onPointerDownCapture={(event) => {
          if (event.isPrimary && event.button === 0 && expanded && !keepDockOpen && !tray.dragging
            && event.currentTarget.contains(event.target as Node)) hideDock(false);
        }}>
        <div className="wall-app-track" style={{ '--initial-app-position': `${-Math.max(0, activeIndex) * 100}%` } as CSSProperties}>
          {available.map(({ id }, index) => (
            <div key={id} className="wall-app-page" data-touch-scroll={id === 'calendar' ? true : undefined} data-position={id === active ? 'active' : index < activeIndex ? 'left' : 'right'}
              inert={id !== active}>
              <WallPageActivity value={id === active}>{pages[id]}</WallPageActivity>
            </div>
          ))}
        </div>
      </section>
      {overlayRef && <div ref={overlayRef} />}
      {status && <div className="wall-edit-overlay wall-layout-status">{status}</div>}
      {active !== 'dashboard' && <DashboardShortcut key={active} onBack={() => onSwitch('dashboard')} />}
      <div className="wall-dock-layer" data-edge={trayEdge} data-expanded={expanded} data-sonos={!!sonos} data-calendar={!!calendar} data-home={!!home}>
        <div ref={dock} className="wall-dock-controls" inert={!expanded}
          {...dockSwipeHandlers} onPointerDown={(event) => startDockSwipe(event, 'hide')}
          onKeyDown={resetDockTimeout}
          onFocus={(event) => { if ((event.target as Element).matches(':focus-visible')) resetDockTimeout(); }}>
          <Panel surface="overlay" className="wall-dock">
            <nav id="wall-dock-apps" className="wall-dock-items" aria-label="App Tray">
              <div className="wall-dock-apps" ref={tray.row}>
                {available.map(({ id, label, Icon }) => (
                  <div key={id} className="app-tray-slot" data-tray-app={id} data-lifted={tray.dragging === id}>
                    <Button variant={active === id ? 'soft' : 'quiet'} aria-current={active === id ? 'page' : undefined}
                      aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
                      onPointerDown={(event) => tray.start(event, id)}
                      onContextMenu={(event) => event.preventDefault()}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && tray.finish(undefined, true)) return;
                        if (!event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
                        event.preventDefault();
                        tray.moveByKey(id, event.key === 'ArrowLeft' ? -1 : 1, available.map((app) => app.id));
                      }}
                      onClick={(event) => {
                        if (event.detail && tray.suppressClick.current) {
                          tray.suppressClick.current = false;
                          return;
                        }
                        onSwitch(id);
                      }}>
                      <Icon size={23} aria-hidden="true" />
                      <span>{label}</span>
                    </Button>
                  </div>
                ))}
              </div>
              <Button variant="quiet" onClick={onSettings}>
                <Settings size={22} aria-hidden="true" />
                <span>Settings</span>
              </Button>
            </nav>
          </Panel>
        </div>
        <Button className="wall-dock-lip" variant="quiet" ref={lip} inert={expanded}
          aria-label="Show App Tray" aria-expanded={expanded} aria-controls="wall-dock-apps"
          {...dockSwipeHandlers} onPointerDown={(event) => startDockSwipe(event, 'show')}
          onClick={(event) => {
            if (event.detail > 0 && ignoreLipClick.current) return;
            resetDockTimeout();
            if (event.detail === 0) requestAnimationFrame(() => {
              dock.current?.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus({ preventScroll: true });
            });
          }}>
          <span aria-hidden="true" />
        </Button>
      </div>
    </main>
  );
}
