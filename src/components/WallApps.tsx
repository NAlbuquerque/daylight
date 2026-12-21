import { ArrowLeft, BicepsFlexed, CalendarDays, Check, CloudSun, Disc3, Dices, Gamepad2, Grid3X3, Grip, House, Images, LayoutDashboard, Music2, PenLine, Settings, Type } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode, type Ref } from 'react';
import { Button, DialogCloseButton } from '../ui/Controls';
import { defaultAppTransition, type AppTransition } from '../domain/wallAppearance';
import { DialogPanel, Panel } from '../ui/Panel';
import { useAppTrayOrder } from './useAppTrayOrder';
import { WallPageActivity } from '../lib/wallPageActivity';
import { GameGuide, type GameId } from './GameGuide';
import { Boxing } from './Boxing';
import { Plinko } from './Plinko';
import { Shuffleboard } from './Shuffleboard';
import { FourInARow } from './FourInARow';
import { TicTacToe } from './TicTacToe';
import { GamesLauncher } from './GamesLauncher';
import type { AdminControls } from './useAdminAccess';
import { Whiteboard } from './Whiteboard';
import './wall-apps.css';

const apps = [
  { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { id: 'letter-board', label: 'Letter Board', Icon: Type },
  { id: 'weather', label: 'Weather', Icon: CloudSun },
  { id: 'calendar', label: 'Calendar', Icon: CalendarDays },
  { id: 'sonos', label: 'Sonos', Icon: Music2 },
  { id: 'home', label: 'Home', Icon: House },
  { id: 'photos', label: 'Photos', Icon: Images },
  { id: 'tic-tac-toe', label: 'Tic Tac Toe', Icon: Gamepad2 },
  { id: 'four-in-a-row', label: 'Four in a Row', Icon: Grid3X3 },
  { id: 'shuffleboard', label: 'Shuffleboard', Icon: Disc3 },
  { id: 'plinko', label: 'Plinko', Icon: Dices },
  { id: 'boxing', label: 'Boxing', Icon: BicepsFlexed },
  { id: 'whiteboard', label: 'Whiteboard', Icon: PenLine },
] as const;
export type WallApp = (typeof apps)[number]['id'];
const defaultOrder = apps.map(({ id }) => id);

const pinsKey = 'daylight.app-tray-pins';

function loadPins(persist: boolean): WallApp[] {
  if (persist) {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(pinsKey) ?? 'null');
      if (Array.isArray(saved) && saved.every((id) => defaultOrder.includes(id))) {
        return defaultOrder.filter((id) => saved.includes(id));
      }
    } catch { /* Storage is optional. */ }
  }
  return defaultOrder.filter((id) => id !== 'home' && id !== 'tic-tac-toe' && id !== 'photos' && id !== 'four-in-a-row' && id !== 'shuffleboard' && id !== 'plinko' && id !== 'boxing' && id !== 'whiteboard');
}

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

export function WallApps({ admin, active, onSwitch, onSettings, dashboard, letterBoard, photos, weather, calendar, sonos, home, status, keepDockOpen, trayEdge = 'top', transition = defaultAppTransition, overlayRef, persistTrayOrder = true, paused = false }: {
  admin?: AdminControls;
  transition?: AppTransition;
  trayEdge?: 'top' | 'bottom';
  active: WallApp;
  onSwitch: (app: WallApp) => void;
  onSettings: () => void;
  dashboard: ReactNode;
  letterBoard: ReactNode;
  photos?: ReactNode;
  weather?: ReactNode;
  calendar?: ReactNode;
  sonos?: ReactNode;
  home?: ReactNode;
  status?: ReactNode;
  keepDockOpen: boolean;
  persistTrayOrder?: boolean;
  paused?: boolean;
  overlayRef?: Ref<HTMLDivElement>;
}) {
  const [dockOpen, setDockOpen] = useState(true);
  const [dockActivity, setDockActivity] = useState(0);
  const dock = useRef<HTMLDivElement>(null);
  const lip = useRef<HTMLButtonElement>(null);
  const dockSwipe = useRef<{ pointer: number; x: number; y: number; action: 'hide' | 'show'; dragging: boolean } | null>(null);
  const ignoreLipClick = useRef(false);
  const tray = useAppTrayOrder(defaultOrder, persistTrayOrder);
  const [pins, setPins] = useState(() => loadPins(persistTrayOrder));
  const picker = useRef<HTMLDialogElement>(null);
  const [guide, setGuide] = useState<GameId>();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editingPins, setEditingPins] = useState(false);

  function togglePin(id: WallApp) {
    const next = pins.includes(id) ? pins.filter((pin) => pin !== id) : [...pins, id];
    setPins(next);
    if (persistTrayOrder) {
      try { localStorage.setItem(pinsKey, JSON.stringify(next)); } catch { /* Storage is optional. */ }
    }
  }

  useEffect(() => {
    if (paused && picker.current?.open) picker.current.close();
    if (paused || guide !== active) setGuide(undefined);
  }, [paused, active, guide]);

  const expanded = dockOpen || keepDockOpen;
  const inward = trayEdge === 'top' ? 1 : -1;
  const [appChange, setAppChange] = useState<{ current: WallApp; previous?: WallApp; transition: AppTransition }>({
    current: active, transition,
  });
  if (appChange.current !== active || appChange.transition !== transition) {
    setAppChange({ current: active, previous: appChange.current !== active ? appChange.current : undefined, transition });
  }

  const hideDock = useCallback((restoreFocus = true) => {
    const focused = restoreFocus && dock.current?.contains(document.activeElement);
    setDockOpen(false);
    if (focused) requestAnimationFrame(() => lip.current?.focus({ preventScroll: true }));
  }, []);

  useEffect(() => {
    if (!expanded || keepDockOpen || pickerOpen || tray.dragging) return;
    const timeout = window.setTimeout(hideDock, 10_000);
    return () => window.clearTimeout(timeout);
  }, [dockActivity, expanded, hideDock, keepDockOpen, pickerOpen, tray.dragging]);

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

  const pages = {
    dashboard, 'letter-board': letterBoard, photos, weather, calendar, sonos, home,
    'tic-tac-toe': <TicTacToe onHelp={() => setGuide('tic-tac-toe')} />,
    'four-in-a-row': <FourInARow onHelp={() => setGuide('four-in-a-row')} />,
    whiteboard: <Whiteboard />,
    boxing: <Boxing onHelp={() => setGuide('boxing')} />,
    plinko: <Plinko onHelp={() => setGuide('plinko')} />,
    shuffleboard: <Shuffleboard onHelp={() => setGuide('shuffleboard')} />,
  };
  const available = tray.order.flatMap((id) => {
    const app = apps.find((entry) => entry.id === id);
    return app && pages[id] != null ? [app] : [];
  });
  const visible = available.filter(({ id }) => pins.includes(id) || id === active);
  return (
    <main className="app wall-view wall-app-shell">
      <section className="wall-app-viewport" data-transition={transition} aria-label="App Canvas"
        onPointerDownCapture={(event) => {
          if (event.isPrimary && event.button === 0 && expanded && !keepDockOpen && !tray.dragging
            && event.currentTarget.contains(event.target as Node)) hideDock(false);
        }}>
        {available.map(({ id }) => (
          <div key={id} className="wall-app-page" data-app={id} data-touch-scroll={id === 'calendar' ? true : undefined} data-position={id === active ? 'active' : 'inactive'}
            data-fade={transition !== 'instant' && appChange.previous ? (id === active ? 'incoming' : id === appChange.previous ? 'outgoing' : undefined) : undefined}
            inert={paused || id !== active}>
            <WallPageActivity value={!paused && id === active && guide !== id}>{pages[id]}</WallPageActivity>
          </div>
        ))}
      </section>
      {overlayRef && <div ref={overlayRef} />}
      {status && <div className="wall-edit-overlay wall-layout-status">{status}</div>}
      {active !== 'dashboard' && <DashboardShortcut key={active} onBack={() => onSwitch('dashboard')} />}
      <div className="wall-dock-layer" data-edge={trayEdge} data-expanded={expanded}>
        <div ref={dock} className="wall-dock-controls" inert={!expanded}
          {...dockSwipeHandlers} onPointerDown={(event) => startDockSwipe(event, 'hide')}
          onKeyDown={resetDockTimeout}
          onFocus={(event) => { if ((event.target as Element).matches(':focus-visible')) resetDockTimeout(); }}>
          <Panel surface="overlay" className="wall-dock">
            <nav id="wall-dock-apps" className="wall-dock-items" aria-label="App Tray">
              <div className="wall-dock-apps" ref={tray.row}>
                {visible.map(({ id, label, Icon }) => (
                  <div key={id} className="app-tray-slot" data-tray-app={id} data-lifted={tray.dragging === id}>
                    <Button variant={active === id ? 'soft' : 'quiet'} aria-current={active === id ? 'page' : undefined}
                      aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
                      onPointerDown={(event) => tray.start(event, id)}
                      onContextMenu={(event) => event.preventDefault()}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && tray.finish(undefined, true)) return;
                        if (!event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
                        event.preventDefault();
                        tray.moveByKey(id, event.key === 'ArrowLeft' ? -1 : 1, visible.map((app) => app.id));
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
              {admin && <GamesLauncher admin={admin} active={expanded && !paused && !keepDockOpen} />}
              <Button variant="quiet" aria-haspopup="dialog" onClick={() => {
                picker.current?.showModal();
                setPickerOpen(true);
              }}>
                <Grip size={23} aria-hidden="true" />
                <span>Apps</span>
              </Button>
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
      {guide && <GameGuide game={guide} onClose={() => setGuide(undefined)} />}
      <DialogPanel ref={picker} className="wall-app-picker" aria-labelledby="wall-app-picker-title"
        onClose={() => { setPickerOpen(false); setEditingPins(false); }}>
        <header>
          <h2 id="wall-app-picker-title">Apps</h2>
          <Button variant={editingPins ? 'primary' : 'soft'} onClick={() => setEditingPins(!editingPins)}>
            {editingPins ? 'Done' : 'Edit tray'}
          </Button>
          <form method="dialog"><DialogCloseButton /></form>
        </header>
        {editingPins && <p>Choose which apps stay in the tray. The current app always appears.</p>}
        <div className="wall-app-grid">
          {available.map(({ id, label, Icon }) => (
            <Button key={id} variant="quiet" aria-pressed={editingPins ? pins.includes(id) : undefined}
              aria-current={!editingPins && active === id ? 'page' : undefined}
              onClick={() => {
                if (editingPins) return togglePin(id);
                picker.current?.close();
                onSwitch(id);
              }}>
              <Icon size={36} aria-hidden="true" />
              {label}
              {editingPins && <span>{pins.includes(id) && <Check size={18} aria-hidden="true" />}</span>}
            </Button>
          ))}
        </div>
      </DialogPanel>
    </main>
  );
}
