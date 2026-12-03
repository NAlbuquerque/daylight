import { defaultArrangeHoldMs, readArrangeHoldMs } from './domain/uiConfig';
import { CalendarApp } from './modules/calendar/CalendarApp';
import { useSonos } from './modules/sonos/useSonos';
import { Sonos } from './modules/sonos/Sonos';
import { Settings } from 'lucide-react';
import { WallApps, type WallApp } from './components/WallApps';
import { SystemSettings } from './components/SystemSettings';
import { Button, Input } from './ui/Controls';
import { useEffect, useRef, useState } from 'react';
import { Dashboard } from './components/Dashboard';
import { DashboardEditor } from './components/DashboardEditor';
import { defaultConfiguration, readLayoutSnapshot, type DashboardConfiguration, type LayoutSnapshot } from './domain/dashboard';
import { visibleTodayEvents } from './modules/today/events';
import { nextTravelEvent } from './modules/today/travel';
import { useTravelEstimate } from './modules/today/useTravelEstimate';
import { useCalendar } from './modules/today/useCalendar';
import { WeatherApp } from './modules/weather/Weather';
import { useWeather } from './modules/weather/useWeather';
import { LetterBoard } from './modules/letter-board/LetterBoard';
import { loadConfiguration, saveConfiguration } from './lib/storage';

const initialView = new URLSearchParams(window.location.search).get('view');
const wallView = initialView === 'wall' || initialView === 'board' || initialView === 'weather' || initialView === 'sonos' || initialView === 'calendar';

export function App() {
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const [wallOverlays, setWallOverlays] = useState<HTMLDivElement | null>(null);
  const [cached] = useState(loadConfiguration);
  const weather = useWeather();
  const [saved, setSaved] = useState<LayoutSnapshot | null>(null);
  const [draft, setDraft] = useState<{ configuration: DashboardConfiguration; revision: number } | null>(null);
  const [connected, setConnected] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [trayEdge, setTrayEdge] = useState<'top' | 'bottom'>(() => {
    try { return localStorage.getItem('daylight.app-tray-edge') === 'bottom' ? 'bottom' : 'top'; }
    catch { return 'top'; }
  });
  const [arrangingDashboard, setArrangingDashboard] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [wallApp, setWallApp] = useState<WallApp>(initialView === 'board' ? 'letter-board' : initialView === 'weather' || initialView === 'calendar' ? initialView : 'dashboard');

  const [sonosEnabled, setSonosEnabled] = useState(false);

  useEffect(() => {
    if (!wallView) return;
    const controller = new AbortController();
    void fetch('/api/sonos?config', { signal: controller.signal })
      .then(async (response) => response.ok && (await response.json()).enabled === true)
      .then((enabled) => {
        if (controller.signal.aborted) return;
        setSonosEnabled(enabled);
        if (enabled && initialView === 'sonos') setWallApp('sonos');
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const [arrangeHoldMs, setArrangeHoldMs] = useState(defaultArrangeHoldMs);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/ui-config', { signal: controller.signal })
      .then(async (response) => response.ok ? await response.json() as { arrangeHoldMs?: unknown } : undefined)
      .then((config) => { if (config && !controller.signal.aborted) setArrangeHoldMs(readArrangeHoldMs(config.arrangeHoldMs)); })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const configuration = draft?.configuration ?? saved?.configuration ?? cached;
  const sonos = useSonos(sonosEnabled && (wallApp === 'sonos' || (wallApp === 'dashboard'
    && configuration.modules.some(({ id, enabled }) => id === 'sonos' && enabled))), wallApp === 'sonos');
  const calendarSnapshot = useCalendar(configuration.regionalPreferences.timeZone, (settingsOpen || (!boardOpen && (!wallView || wallApp === 'dashboard'))),
    configuration.modules.some(({ id, enabled }) => id === 'countdown' && enabled),
    wallView && configuration.modules.some(({ id, enabled }) => id === 'agenda' && enabled));
  const calendar = calendarSnapshot?.data.status === 'demo' ? undefined
    : calendarSnapshot ?? { calendars: [], data: { status: 'loading' as const } };
  const travelEvent = wallView && wallApp === 'dashboard' && !draft && saved && calendar?.data.status === 'ready'
    && configuration.moduleSettings.agenda.showTravelEstimates !== false
    && calendar.travelCalendars && configuration.modules.some(({ id, enabled }) => id === 'agenda' && enabled)
    ? nextTravelEvent(visibleTodayEvents(calendar.data.events, configuration.moduleSettings.agenda, calendar.calendars),
      calendar.travelCalendars, Date.now())
    : undefined;
  const travel = useTravelEstimate(travelEvent?.id);
  const layoutLocked = saving || !saved;
  const conflict = draft !== null && saved !== null && draft.revision !== saved.revision;

  function openSettings() {
    settingsDialog.current?.showModal();
    setSettingsOpen(true);
  }

  function switchWallApp(app: WallApp) {
    const url = new URL(window.location.href);
    url.searchParams.set('view', app === 'letter-board' ? 'board' : app === 'dashboard' ? 'wall' : app);
    window.history.replaceState(null, '', url);
    setWallApp(app);
  }

  useEffect(() => {
    if (saving) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch('/api/layout', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw new Error('Layout is unavailable.');
        const latest = readLayoutSnapshot(await response.json());
        if (!latest) throw new Error('Layout response is invalid.');
        if (controller.signal.aborted) return;
        setSaved((current) => current?.revision === latest.revision && current.requiresPin === latest.requiresPin ? current : latest);
        setConnected(true);
      } catch {
        if (!controller.signal.aborted) setConnected(false);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 1000);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [saving]);

  useEffect(() => {
    if (saved) saveConfiguration(saved.configuration);
  }, [saved]);

  function edit(next: DashboardConfiguration) {
    if (saving || !saved) return;
    setError('');
    setDraft((current) => ({ configuration: next, revision: current?.revision ?? saved.revision }));
  }

  function discard() {
    setDraft(null);
    setPin('');
    setError('');
  }

  async function apply() {
    if (!draft || !connected || saving || conflict) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/layout', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, pin }),
        signal: AbortSignal.timeout(5000),
      });
      const result = await response.json();
      if (response.ok) {
        const latest = readLayoutSnapshot(result);
        if (!latest) throw new Error('Layout response is invalid.');
        setSaved(latest);
        discard();
        return true;
      } else {
        const latest = response.status === 409 ? readLayoutSnapshot(result.latest) : null;
        if (latest) setSaved(latest);
        setError(result.error || 'Could not apply the layout.');
      }
    } catch {
      setError('Could not confirm the save. Reconnecting to the dashboard.');
      setConnected(false);
    } finally {
      setPin('');
      setSaving(false);
    }
  }

  function renderLayoutStatus(onFinish?: () => void) {
    const message = conflict ? 'Another screen saved a newer layout. Discard this draft to load it.'
      : error || (!connected ? 'Connecting to the shared layout…'
        : onFinish ? '' : draft ? 'Previewing changes on this screen.' : 'Shared layout synced.');
    return (
      <div className="layout-sync">
        {message && <div role="status">{message}</div>}
        {draft && (
          <form onSubmit={async (event) => {
            event.preventDefault();
            if (await apply()) onFinish?.();
          }}>
            {saved?.requiresPin && !conflict ? (
              <label>Edit PIN <Input type="password" inputMode="numeric" autoComplete="off" required value={pin} onChange={(event) => setPin(event.target.value)} /></label>
            ) : null}
            <Button type="button" disabled={saving} onClick={() => { discard(); onFinish?.(); }}>Discard</Button>
            <Button variant="primary" type="submit" disabled={!connected || saving || conflict}>{saving ? 'Applying…' : 'Apply'}</Button>
          </form>
        )}
      </div>
    );
  }

  const layoutStatus = renderLayoutStatus();
  const showStatus = !connected || !!draft || !!error;
  const letterBoard = (
    <LetterBoard
      as={wallView ? 'section' : 'main'}
      message={configuration.moduleSettings.letterBoard.message}
      canEdit={!layoutLocked}
      style={configuration.moduleSettings.letterBoard.style}
      onChange={(message, style) => edit({
        ...configuration,
        moduleSettings: { ...configuration.moduleSettings, letterBoard: { message, style } },
      })}
      onClose={wallView ? undefined : () => setBoardOpen(false)}
      status={!wallView && showStatus ? layoutStatus : undefined}
    />
  );
  const dashboard = (
    <Dashboard weather={weather} sonosFavorites={sonosEnabled ? sonos.favorites : undefined}
      sonos={sonosEnabled ? sonos.state : { status: 'disabled' }}
      sonosControls={sonosEnabled ? sonos : undefined}
      onOpenSonos={sonosEnabled ? () => switchWallApp('sonos') : undefined}
      configuration={configuration} calendar={calendar} travel={travel}
      onChange={edit}
      onOpenWeather={() => { if (wallView) switchWallApp('weather'); else window.location.assign('?view=weather'); }}
      onOpenCalendar={() => { if (wallView) switchWallApp('calendar'); else window.location.assign('?view=calendar'); }}
      layoutLocked={layoutLocked} wall={wallView} arrangeHoldMs={arrangeHoldMs} overlayHost={wallApp === 'dashboard' ? wallOverlays : null}
      onArrangeChange={setArrangingDashboard}
      renderTrayActions={draft ? renderLayoutStatus : undefined}
      status={wallView && wallApp === 'dashboard' && showStatus ? layoutStatus : undefined} />
  );

  return (
    <>
      <SystemSettings preferences={configuration.regionalPreferences} dialogRef={settingsDialog}
        sonosLayout={configuration.moduleSettings.sonos?.layout ?? 'compact'}
        onSonosLayoutChange={(layout) => edit({ ...configuration, moduleSettings: { ...configuration.moduleSettings, sonos: { layout } } })}
        trayEdge={wallView ? trayEdge : undefined} onTrayEdgeChange={(edge) => {
          setTrayEdge(edge);
          try { localStorage.setItem('daylight.app-tray-edge', edge); } catch { /* Keep the current selection. */ }
        }}
        onClose={() => setSettingsOpen(false)} calendars={calendar?.calendars} todaySettings={configuration.moduleSettings.agenda}
        layoutLocked={layoutLocked}
        onTodaySettingsChange={(agenda) => edit({ ...configuration, moduleSettings: { ...configuration.moduleSettings, agenda } })} />
      {wallView ? (
        <WallApps active={wallApp} onSwitch={switchWallApp} trayEdge={trayEdge} overlayRef={setWallOverlays}
          onSettings={openSettings} dashboard={dashboard} letterBoard={letterBoard}
          weather={<WeatherApp preferences={configuration.regionalPreferences} data={weather} />}
          calendar={<CalendarApp active={wallApp === 'calendar'} preferences={configuration.regionalPreferences}
            settings={configuration.moduleSettings.agenda} />}
          sonos={sonosEnabled ? <Sonos {...sonos} /> : undefined}
          status={showStatus && wallApp !== 'dashboard' ? layoutStatus : undefined} keepDockOpen={settingsOpen} />
      ) : boardOpen ? letterBoard : (
        <main className="app">
          <header className="product">
            <i />Daylight <a href="?view=wall">Open wall view</a>
            <Button variant="quiet" onClick={() => { setArrangingDashboard(false); setBoardOpen(true); }}>Letter Board</Button>
            <Button variant="quiet" onClick={openSettings}><Settings size={17} aria-hidden="true" /> Settings</Button>
            {import.meta.env.DEV ? <a href="?view=modules">Module lab</a> : null}
          </header>
          {!arrangingDashboard && layoutStatus}
          <div className="demo" inert={layoutLocked}>
            {dashboard}
            <DashboardEditor configuration={configuration} onChange={edit} onReset={() => edit(defaultConfiguration)} />
          </div>
        </main>
      )}
    </>
  );
}
