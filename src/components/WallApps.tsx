import { CalendarDays, CloudSun, LayoutDashboard, Music2, Settings, Type } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { Button } from '../ui/Controls';
import { Panel } from '../ui/Panel';
import { useAppTrayOrder } from './useAppTrayOrder';
import './wall-apps.css';

const apps = [
  { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { id: 'letter-board', label: 'Letter Board', Icon: Type },
  { id: 'weather', label: 'Weather', Icon: CloudSun },
  { id: 'calendar', label: 'Calendar', Icon: CalendarDays },
  { id: 'sonos', label: 'Sonos', Icon: Music2 },
] as const;
export type WallApp = (typeof apps)[number]['id'];
const defaultOrder = apps.map(({ id }) => id);

type Swipe = {
  pointer: number;
  x: number;
  y: number;
  started: number;
  direction: number;
  furthest: number;
};

export function WallApps({ active, onSwitch, onSettings, dashboard, letterBoard, weather, calendar, sonos, status, keepDockOpen }: {
  active: WallApp;
  onSwitch: (app: WallApp) => void;
  onSettings: () => void;
  dashboard: ReactNode;
  letterBoard: ReactNode;
  weather?: ReactNode;
  calendar?: ReactNode;
  sonos?: ReactNode;
  status?: ReactNode;
  keepDockOpen: boolean;
}) {
  const [dockOpen, setDockOpen] = useState(true);
  const [dockActivity, setDockActivity] = useState(0);
  const dock = useRef<HTMLDivElement>(null);
  const lip = useRef<HTMLButtonElement>(null);
  const gesture = useRef<Swipe | null>(null);
  const dockSwipe = useRef<{ pointer: number; x: number; y: number; direction: 1 | -1; dragging: boolean } | null>(null);
  const ignoreLipClick = useRef(false);
  const tray = useAppTrayOrder(defaultOrder);
  const expanded = dockOpen || keepDockOpen;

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

  function startDockSwipe(event: PointerEvent<HTMLElement>, direction: 1 | -1) {
    if (direction === 1) resetDockTimeout();
    else ignoreLipClick.current = false;
    if (!event.isPrimary || event.button !== 0 || keepDockOpen || dockSwipe.current) return;
    dockSwipe.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, direction, dragging: false };
  }

  function moveDockSwipe(event: PointerEvent<HTMLElement>) {
    if (tray.move(event)) return;
    const swipe = dockSwipe.current;
    if (!swipe || swipe.pointer !== event.pointerId) return;
    const distance = (event.clientY - swipe.y) * swipe.direction;
    const across = Math.abs(event.clientX - swipe.x);
    const target = event.currentTarget;
    if (!swipe.dragging) {
      if (distance < 8 || distance < across) return;
      swipe.dragging = true;
      target.setPointerCapture(event.pointerId);
      target.dataset.dragging = 'true';
      if (swipe.direction === -1) ignoreLipClick.current = true;
    }
    target.style.setProperty('--dock-swipe', `${Math.max(0, Math.min(28, distance)) * swipe.direction}px`);
  }

  function finishDockSwipe(event: PointerEvent<HTMLElement>, canceled = false) {
    const swipe = dockSwipe.current;
    if (!swipe || swipe.pointer !== event.pointerId) return;
    dockSwipe.current = null;
    delete event.currentTarget.dataset.dragging;
    event.currentTarget.style.removeProperty('--dock-swipe');
    const distance = (event.clientY - swipe.y) * swipe.direction;
    if (canceled || keepDockOpen || !swipe.dragging || distance < 26) return;
    if (swipe.direction === 1) hideDock();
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

  const pages = { dashboard, 'letter-board': letterBoard, weather, calendar, sonos };
  const available = tray.order.flatMap((id) => {
    const app = apps.find((entry) => entry.id === id);
    return app && pages[id] != null ? [app] : [];
  });
  const activeIndex = available.findIndex(({ id }) => id === active);

  function start(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0 || gesture.current) return;
    const target = event.target as Element;
    if (target.closest('button, a, input, select, textarea, label, summary, [contenteditable]')
      || event.currentTarget.querySelector('.wall-app-page[data-position="active"] :is(.arranging, [data-editing="true"])')) return;
    gesture.current = {
      pointer: event.pointerId, x: event.clientX, y: event.clientY,
      started: event.timeStamp, direction: 0, furthest: 0,
    };
  }

  function move(event: PointerEvent<HTMLElement>) {
    const swipe = gesture.current;
    if (!swipe || swipe.pointer !== event.pointerId) return;
    const horizontal = event.clientX - swipe.x;
    const vertical = event.clientY - swipe.y;
    const viewport = event.currentTarget;
    if (!swipe.direction) {
      const across = Math.abs(horizontal);
      const down = Math.abs(vertical);
      if (down >= 16 && down > across * 1.25) {
        gesture.current = null;
        return;
      }
      if (across < 10 || across < down) return;
      swipe.direction = Math.sign(horizontal);
      viewport.setPointerCapture(event.pointerId);
      viewport.dataset.swiping = 'true';
    }
    const neighbor = available[activeIndex - swipe.direction];
    swipe.furthest = Math.max(swipe.furthest, horizontal * swipe.direction);
    const distance = neighbor && horizontal * swipe.direction > 0
      ? Math.min(viewport.clientWidth, Math.abs(horizontal)) * swipe.direction
      : Math.max(-28, Math.min(28, horizontal * 0.2));
    viewport.style.setProperty('--app-swipe', `${distance}px`);
  }

  function finish(event: PointerEvent<HTMLElement>, canceled = false) {
    const swipe = gesture.current;
    if (!swipe || swipe.pointer !== event.pointerId) return;
    gesture.current = null;
    const viewport = event.currentTarget;
    delete viewport.dataset.swiping;
    viewport.style.removeProperty('--app-swipe');
    if (canceled || !swipe.direction) return;
    const neighbor = available[activeIndex - swipe.direction];
    if (!neighbor) return;

    const distance = (event.clientX - swipe.x) * swipe.direction;
    const threshold = Math.max(32, Math.min(56, viewport.clientWidth * 0.08));
    const easedBack = swipe.furthest - distance <= 14;
    const crossedThreshold = swipe.furthest >= threshold && easedBack;
    const flick = distance >= 24 && easedBack && event.timeStamp - swipe.started <= 260;
    if (distance >= threshold || crossedThreshold || flick) {
      onSwitch(neighbor.id);
    }
  }

  return (
    <main className="app wall-view wall-app-shell">
      <section className="wall-app-viewport" aria-label="App Canvas"
        onPointerDownCapture={(event) => {
          if (event.isPrimary && event.button === 0 && expanded && !keepDockOpen && !tray.dragging) hideDock(false);
        }}
        onPointerDown={start} onPointerMove={move}
        onPointerUp={(event) => finish(event)}
        onPointerLeave={(event) => { if (!gesture.current?.direction) finish(event, true); }}
        onPointerCancel={(event) => finish(event, true)}
        onLostPointerCapture={(event) => {
          // A touch starts captured by the child it hit. Moving capture here
          // sends a bubbling lostpointercapture from that child.
          if (event.target === event.currentTarget) finish(event, true);
        }}>
        {available.map(({ id }, index) => (
          <div key={id} className="wall-app-page" data-position={id === active ? 'active' : index < activeIndex ? 'left' : 'right'}
            style={{ '--app-position': `${(index - activeIndex) * 100}%` } as CSSProperties} inert={id !== active}>
            {pages[id]}
          </div>
        ))}
      </section>
      {status && <div className="wall-edit-overlay wall-layout-status">{status}</div>}
      <div className="wall-dock-layer" data-expanded={expanded} data-sonos={!!sonos} data-calendar={!!calendar}>
        <div ref={dock} className="wall-dock-controls" inert={!expanded}
          {...dockSwipeHandlers} onPointerDown={(event) => startDockSwipe(event, 1)}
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
          {...dockSwipeHandlers} onPointerDown={(event) => startDockSwipe(event, -1)}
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
