import { ArrowLeft, Grip, LayoutDashboard, Settings } from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode, type Ref } from 'react';
import { wallpaperStyle } from './wallpaperStyle';
import { Button, DialogCloseButton } from '../ui/Controls';
import type { RegionalPreferences } from '../domain/dashboard';
import { useClockTime } from '../lib/useClockTime';
import { formatClock } from '../lib/format';
import { type Wallpaper, type AppClockPosition, defaultAppTransition, type AppTransition } from '../domain/wallAppearance';
import { DialogPanel, Panel } from '../ui/Panel';
import { apps, isGame, type AppTray, type WallApp } from './useAppTray';
import { WallPageActivity } from '../lib/wallPageActivity';
import { GameGuide, type GameId } from './GameGuide';
import { OneSecond } from './OneSecond';
import { TriviaGame } from './Trivia';
import { Boxing } from './Boxing';
import { Plinko } from './Plinko';
import { Shuffleboard } from './Shuffleboard';
import { FourInARow } from './FourInARow';
import { TicTacToe } from './TicTacToe';
import { GamesLauncher } from './GamesLauncher';
import type { AdminControls } from './useAdminAccess';
import { Whiteboard } from './Whiteboard';
import './wall-apps.css';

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

const AppClock = memo(function AppClock({ preferences }: { preferences: RegionalPreferences }) {
  const now = useClockTime();
  const clock = formatClock(now, preferences);
  const date = new Intl.DateTimeFormat(preferences.locale, {
    timeZone: preferences.timeZone, weekday: 'long', month: 'short', day: 'numeric',
  }).formatToParts(now).map(({ type, value }, index) =>
    type === 'weekday' ? <strong key={index}>{value}</strong> : value);

  return <time className="wall-app-clock" dateTime={now.toISOString()}>
    <span>{date}</span>
    <span className="wall-clock-time">{clock.time}{clock.period && <small> {clock.period}</small>}</span>
  </time>;
});

export function WallApps({ wallpaper, admin, appClock = 'off', preferences, active, onSwitch, onSettings, dashboard, letterBoard, photos, weather, calendar, sonos, home, status, keepDockOpen, transition = defaultAppTransition, overlayRef, tray, paused = false }: {
  admin?: AdminControls;
  wallpaper?: Wallpaper;
  transition?: AppTransition;
  appClock?: AppClockPosition;
  preferences?: RegionalPreferences;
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
  tray: AppTray;
  paused?: boolean;
  overlayRef?: Ref<HTMLDivElement>;
}) {
  const [dockOpen, setDockOpen] = useState(true);
  const [dockActivity, setDockActivity] = useState(0);
  const dock = useRef<HTMLDivElement>(null);
  const lip = useRef<HTMLButtonElement>(null);
  const dockSwipe = useRef<{ pointer: number; x: number; y: number; action: 'hide' | 'show'; dragging: boolean } | null>(null);
  const ignoreLipClick = useRef(false);
  const picker = useRef<HTMLDialogElement>(null);
  const [guide, setGuide] = useState<GameId>();
  const [gamesOpen, setGamesOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  useEffect(() => {
    if (paused && picker.current?.open) picker.current.close();
    if (paused || guide !== active) setGuide(undefined);
  }, [paused, active, guide]);

  const expanded = dockOpen || keepDockOpen;
  const inward = tray.edge === 'top' ? 1 : -1;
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
    if (!expanded || keepDockOpen || pickerOpen || gamesOpen || tray.dragging) return;
    const timeout = window.setTimeout(hideDock, 10_000);
    return () => window.clearTimeout(timeout);
  }, [dockActivity, expanded, hideDock, keepDockOpen, pickerOpen, gamesOpen, tray.dragging]);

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
    whiteboard: <Whiteboard admin={admin} />,
    'one-second': active === 'one-second' ? <OneSecond preferences={preferences} onHelp={() => setGuide('one-second')} /> : null,
    trivia: active === 'trivia' ? <TriviaGame /> : null,
    boxing: <Boxing onHelp={() => setGuide('boxing')} />,
    plinko: <Plinko onHelp={() => setGuide('plinko')} />,
    shuffleboard: <Shuffleboard onHelp={() => setGuide('shuffleboard')} />,
  };
  const available = tray.order.flatMap((id) => {
    const app = apps.find((entry) => entry.id === id);
    return app && pages[id] != null ? [app] : [];
  });
  const trayApps = available.filter(({ id }) => !isGame(id));
  const playing = isGame(active);
  const clockEdge = preferences && !paused && !playing && active !== 'dashboard' && appClock !== 'off' ? appClock : undefined;
  const visible = trayApps.filter(({ id }) => tray.pins.includes(id) || id === active);
  return (
    <main className="app wall-view wall-app-shell" data-clock={clockEdge} data-active-app={active}>
      {clockEdge && preferences && <AppClock preferences={preferences} />}
      <section className="wall-app-viewport" data-transition={transition} aria-label="App Canvas"
        onPointerDownCapture={(event) => {
          if (event.isPrimary && event.button === 0 && expanded && !keepDockOpen && !tray.dragging
            && event.currentTarget.contains(event.target as Node)) hideDock(false);
        }}>
        {available.map(({ id }) => (
          <div key={id} className="wall-app-page" data-app={id} data-touch-scroll={id === 'calendar' ? true : undefined} data-position={id === active ? 'active' : 'inactive'}
            style={id === 'dashboard' && wallpaper ? wallpaperStyle(wallpaper) : undefined}
            data-wallpaper={id === 'dashboard' && wallpaper ? true : undefined}
            data-fade={transition !== 'instant' && appChange.previous ? (id === active ? 'incoming' : id === appChange.previous ? 'outgoing' : undefined) : undefined}
            onScroll={({ currentTarget }) => currentTarget.toggleAttribute('data-scrolled', currentTarget.scrollTop > 0)}
            inert={paused || id !== active}>
            <WallPageActivity value={!paused && id === active && guide !== id && !(playing && gamesOpen) && !(id === 'trivia' && (pickerOpen || keepDockOpen))}>{pages[id]}</WallPageActivity>
          </div>
        ))}
      </section>
      {overlayRef && <div ref={overlayRef} />}
      {status && <div className="wall-edit-overlay wall-layout-status">{status}</div>}
      {active !== 'dashboard' && <DashboardShortcut key={active} onBack={() => onSwitch('dashboard')} />}
      <div className="wall-dock-layer" data-edge={tray.edge} data-expanded={expanded}>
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
              <GamesLauncher admin={admin} current={playing ? active : undefined} onPlay={onSwitch}
                onOpenChange={setGamesOpen} />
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
        onClose={() => setPickerOpen(false)}>
        <header>
          <h2 id="wall-app-picker-title"><Grip size="1em" aria-hidden="true" />Apps</h2>
          <form method="dialog"><DialogCloseButton /></form>
        </header>
        <div className="wall-app-grid">
          {trayApps.filter(({ id }) => id !== 'dashboard').map(({ id, label, Icon }) => (
            <Button key={id} variant="quiet"
              onClick={() => {
                picker.current?.close();
                onSwitch(id);
              }}>
              <Icon size={36} aria-hidden="true" />
              {label}
            </Button>
          ))}
        </div>
      </DialogPanel>
    </main>
  );
}
