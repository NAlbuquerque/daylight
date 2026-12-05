import { DialogPanel } from './ui/Panel';
import { FrontDoor } from './modules/home/FrontDoor';
import { useFrontDoor } from './modules/home/useFrontDoor';
import { defaultArrangeHoldMs, readArrangeHoldMs } from './domain/uiConfig';
import { HomeApp } from './modules/home/HomeApp';
import { useHomeAssistant } from './modules/home/useHomeAssistant';
import { CalendarApp } from './modules/calendar/CalendarApp';
import { useSonos } from './modules/sonos/useSonos';
import { Sonos } from './modules/sonos/Sonos';
import { Settings } from 'lucide-react';
import { WallApps, type WallApp } from './components/WallApps';
import { SystemSettings } from './components/SystemSettings';
import { Button } from './ui/Controls';
import { EditPinField } from './components/EditPinField';
import { useEffect, useRef, useState } from 'react';
import { Dashboard } from './components/Dashboard';
import { DashboardEditor } from './components/DashboardEditor';
import { defaultConfiguration, readLayoutSnapshot, type DashboardConfiguration, type LayoutSnapshot } from './domain/dashboard';
import { visibleTodayEvents } from './modules/today/events';
import { nextTravelEvent } from './modules/today/travel';
import { useTravelEstimate } from './modules/today/useTravelEstimate';
import { useCalendar } from './modules/today/useCalendar';
import { WeatherStationApp } from './modules/weather/WeatherStation';
import { useWeather } from './modules/weather/useWeather';
import { LetterBoard } from './modules/letter-board/LetterBoard';
import { loadConfiguration, saveConfiguration } from './lib/storage';

const initialView = new URLSearchParams(window.location.search).get('view') ?? 'wall';
const wallView = initialView === 'wall' || initialView === 'board' || initialView === 'weather' || initialView === 'sonos' || initialView === 'calendar' || initialView === 'home';

type SettingsChanges = Partial<DashboardConfiguration['moduleSettings']>;
type LayoutChange = Pick<LayoutSnapshot, 'configuration' | 'revision'>;

async function saveLayout(change: LayoutChange) {
  const response = await fetch('/api/layout', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(change),
    signal: AbortSignal.timeout(5000),
  });
  const result = await response.json();
  const latest = readLayoutSnapshot(response.ok ? result : result.latest);
  if (response.ok && !latest) throw new Error('Layout response is invalid.');
  return { ok: response.ok, status: response.status, latest, error: result.error };
}

export function App() {
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const [wallOverlays, setWallOverlays] = useState<HTMLDivElement | null>(null);
  const [cached] = useState(loadConfiguration);
  const weather = useWeather();
  const [saved, setSaved] = useState<LayoutSnapshot | null>(null);
  const [draft, setDraft] = useState<{ configuration: DashboardConfiguration; revision: number } | null>(null);
  const [connected, setConnected] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<{ base: LayoutSnapshot; changes: SettingsChanges } | null>(null);
  const [settingsError, setSettingsError] = useState('');
  const [pinEntry, setPinEntry] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [securityError, setSecurityError] = useState('');
  const [securityBusy, setSecurityBusy] = useState(false);
  const securityDialog = useRef<HTMLDialogElement>(null);
  const pendingAdminAction = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/access', { signal: controller.signal }).then(async (response) => {
      if (response.ok) setUnlocked((await response.json()).unlocked === true);
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  const [trayEdge, setTrayEdge] = useState<'top' | 'bottom'>(() => {
    try { return localStorage.getItem('daylight.app-tray-edge') === 'bottom' ? 'bottom' : 'top'; }
    catch { return 'top'; }
  });
  const [arrangingDashboard, setArrangingDashboard] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [wallApp, setWallApp] = useState<WallApp>(initialView === 'board' ? 'letter-board' : initialView === 'weather' || initialView === 'calendar' || initialView === 'home' ? initialView : 'dashboard');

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

  const baseConfiguration = draft?.configuration ?? saved?.configuration ?? cached;
  const configuration = settingsDraft
    ? { ...baseConfiguration, moduleSettings: { ...baseConfiguration.moduleSettings, ...settingsDraft.changes } }
    : baseConfiguration;
  const moduleSettings = { ...(saved?.configuration ?? cached).moduleSettings, ...settingsDraft?.changes };
  const needsSettingsPin = !!saved?.requiresPin && !unlocked;
  const frontDoor = useFrontDoor(wallView);
  const home = useHomeAssistant(wallView && (wallApp === 'home' || settingsOpen || (wallApp === 'dashboard'
    && configuration.modules.some(({ id, enabled }) => id === 'home' && enabled))));
  const homeSnapshot = wallView ? home.snapshot : { status: 'wall-only' as const };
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

  function closeSettings() { setSettingsOpen(false); }

  function promptUnlock(action?: () => void) {
    pendingAdminAction.current = action;
    setSecurityError('');
    setPinEntry('');
    if (!securityDialog.current?.open) securityDialog.current?.showModal();
  }

  function authorize(action: () => void, force = false) {
    if (force) setUnlocked(false);
    if (force || needsSettingsPin) promptUnlock(action);
    else action();
  }

  async function changeAccess(action: 'unlock' | 'lock') {
    setSecurityBusy(true);
    setSecurityError('');
    try {
      const response = await fetch('/api/access', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'unlock' ? { action, pin: pinEntry } : { action }),
        signal: AbortSignal.timeout(5000),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not change the lock.');
      setUnlocked(result.unlocked === true);
      if (action === 'unlock') {
        const next = pendingAdminAction.current;
        pendingAdminAction.current = undefined;
        securityDialog.current?.close();
        next?.();
      }
    } catch (error) {
      setSecurityError(error instanceof Error ? error.message : 'Could not change the lock.');
    } finally {
      setPinEntry('');
      setSecurityBusy(false);
    }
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
    let layoutTag: string | null = null;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch('/api/layout', {
          headers: layoutTag ? { 'If-None-Match': layoutTag } : undefined,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (response.status === 304) {
          if (!controller.signal.aborted) setConnected(true);
          return;
        }
        if (!response.ok) throw new Error('Layout is unavailable.');
        const latest = readLayoutSnapshot(await response.json());
        if (!latest) throw new Error('Layout response is invalid.');
        if (controller.signal.aborted) return;
        layoutTag = response.headers.get('ETag');
        setSaved((current) => !layoutTag && current?.revision === latest.revision
          && current.requiresPin === latest.requiresPin ? current : latest);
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
    setError('');
  }

  function editSettings(changes: SettingsChanges) {
    if (!saved || !connected) return;
    setSettingsError('');
    setSettingsDraft((current) => ({ base: current?.base ?? saved, changes: { ...current?.changes, ...changes } }));
    if (needsSettingsPin) promptUnlock();
  }

  useEffect(() => {
    if (!settingsDraft || !connected || saving || needsSettingsPin) return;
    const { base, changes } = settingsDraft;
    // Coalesce consecutive color-picker updates while keeping writes serialized.
    const timer = window.setTimeout(async () => {
      setSaving(true);
      try {
        const result = await saveLayout({
          revision: base.revision,
          configuration: { ...base.configuration, moduleSettings: { ...base.configuration.moduleSettings, ...changes } },
        });
        if (result.ok && result.latest) {
          const latest = result.latest;
          setSaved(latest);
          setSettingsDraft((current) => {
            if (!current) return null;
            const remaining = { ...current.changes };
            for (const key of Object.keys(changes) as (keyof SettingsChanges)[]) {
              if (remaining[key] === changes[key]) delete remaining[key];
            }
            return Object.keys(remaining).length ? { base: latest, changes: remaining } : null;
          });
          // A draft from this revision can keep its placement edits after a settings-only save.
          setDraft((current) => current?.revision === base.revision ? {
            revision: latest.revision,
            configuration: { ...current.configuration, moduleSettings: { ...current.configuration.moduleSettings, ...changes } },
          } : current);
        } else if (result.status === 401) {
          setUnlocked(false);
        } else {
          if (result.latest) setSaved(result.latest);
          setSettingsDraft(null);
          setSettingsError(result.status === 409
            ? 'Settings changed on another screen. Review the latest values and make your change again.'
            : result.error || 'Could not save settings.');
        }
      } catch {
        setSettingsDraft(null);
        setSettingsError('Could not confirm the settings save. Reconnecting…');
        setConnected(false);
      } finally {
        setSaving(false);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [settingsDraft, connected, saving, needsSettingsPin]);

  async function apply() {
    if (!draft || !connected || saving || conflict || settingsDraft) return;
    setSaving(true);
    setError('');
    try {
      const result = await saveLayout(draft);
      if (result.status === 401) { setUnlocked(false); promptUnlock(); return; }
      if (result.ok && result.latest) {
        setSaved(result.latest);
        discard();
        return true;
      }
      if (result.latest) setSaved(result.latest);
      setError(result.error || 'Could not apply the layout.');
    } catch {
      setError('Could not confirm the save. Reconnecting to the dashboard.');
      setConnected(false);
    } finally {
        setSaving(false);
    }
  }

  function renderSettingsStatus() {
    const message = settingsError || (!connected ? 'Connecting to the shared layout…' : '');
    if (settingsDraft && needsSettingsPin) return <div className="layout-sync">
      <Button onClick={() => promptUnlock()}>Unlock to save</Button>
    </div>;
    return message ? <div className="layout-sync" role="status">{message}</div> : undefined;
  }

  function renderLayoutStatus(onFinish?: () => void) {
    const message = conflict ? 'Another screen saved a newer layout. Discard this draft to load it.'
      : error || settingsError || (!connected ? 'Connecting to the shared layout…'
        : onFinish ? '' : draft ? 'Previewing changes on this screen.' : 'Shared layout synced.');
    return (
      <div className="layout-sync">
        {message && <div role="status">{message}</div>}
        {draft && (
          <form onSubmit={async (event) => {
            event.preventDefault();
            const finish = async () => { if (await apply()) onFinish?.(); };
            if (needsSettingsPin) promptUnlock(() => void finish());
            else await finish();
          }}>
            <Button type="button" disabled={saving} onClick={() => { discard(); onFinish?.(); }}>Discard</Button>
            <Button variant="primary" type="submit" disabled={!connected || saving || conflict || !!settingsDraft}>{saving ? 'Applying…' : 'Apply'}</Button>
          </form>
        )}
      </div>
    );
  }

  const layoutStatus = renderLayoutStatus();
  const hasLayoutStatus = !connected || !!draft || !!error || !!settingsError;
  const showStatus = !settingsOpen && hasLayoutStatus;
  const letterBoard = (
    <LetterBoard
      as={wallView ? 'section' : 'main'}
      settings={configuration.moduleSettings.letterBoard}
      canEdit={!layoutLocked}
      onChange={(letterBoard) => edit({
        ...configuration,
        moduleSettings: { ...configuration.moduleSettings, letterBoard },
      })}
      onClose={wallView ? undefined : () => setBoardOpen(false)}
      status={!wallView && showStatus ? layoutStatus : undefined}
    />
  );
  const dashboard = (
    <Dashboard weather={weather} home={homeSnapshot} homeControls={wallView ? home : undefined}
      onOpenHome={wallView ? () => switchWallApp('home') : undefined}
      sonosFavorites={sonosEnabled ? sonos.favorites : undefined}
      sonos={sonosEnabled ? sonos.state : { status: 'disabled' }}
      sonosControls={sonosEnabled ? sonos : undefined}
      onOpenSonos={sonosEnabled ? () => switchWallApp('sonos') : undefined}
      configuration={configuration} calendar={calendar} travel={travel}
      onChange={edit}
      onOpenWeather={() => { if (wallView) switchWallApp('weather'); else window.location.assign('?view=weather'); }}
      onOpenCalendar={() => { if (wallView) switchWallApp('calendar'); else window.location.assign('?view=calendar'); }}
      layoutLocked={layoutLocked} wall={wallView} arrangeHoldMs={arrangeHoldMs} overlayHost={wallApp === 'dashboard' ? wallOverlays : null}
      onArrangeChange={setArrangingDashboard}
      renderTrayActions={draft && !settingsOpen ? renderLayoutStatus : undefined}
      status={wallView && wallApp === 'dashboard' && showStatus ? layoutStatus : undefined} />
  );

  return (
    <>
      {frontDoor.view && <FrontDoor ringing={frontDoor.view.ringing} onClose={frontDoor.close} />}
      <DialogPanel ref={securityDialog} className="security-dialog" aria-labelledby="security-title"
        onCancel={(event) => { if (securityBusy) event.preventDefault(); else setSettingsDraft(null); }}
        onClose={() => { pendingAdminAction.current = undefined; setPinEntry(''); }}>
        <form onSubmit={(event) => { event.preventDefault(); void changeAccess('unlock'); }}>
          <h2 id="security-title">Unlock Daylight</h2>
          <EditPinField value={pinEntry} onChange={setPinEntry} touch={wallView} autoFocus />
          {securityError && <p role="alert">{securityError}</p>}
          <Button onClick={() => { if (!securityBusy) { setSettingsDraft(null); securityDialog.current?.close(); } }}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={securityBusy}>Unlock</Button>
        </form>
      </DialogPanel>
      <SystemSettings admin={{ configured: !!saved?.requiresPin, unlocked, requestUnlock: promptUnlock, authorize,
        lock: () => void changeAccess('lock'), error: securityDialog.current?.open ? '' : securityError }}
        preferences={configuration.regionalPreferences} dialogRef={settingsDialog}
        layoutStatus={settingsOpen ? renderSettingsStatus() : undefined}
        savingSettings={settingsOpen && !!settingsDraft && !needsSettingsPin && connected}
        homeSnapshot={homeSnapshot} homeSettings={moduleSettings.home}
        onHomeSettingsChange={(home) => editSettings({ home })}
        sonosLayout={moduleSettings.sonos?.layout}
        onSonosLayoutChange={(layout) => editSettings({ sonos: layout ? { layout } : undefined })}
        trayEdge={wallView ? trayEdge : undefined} onTrayEdgeChange={(edge) => {
          setTrayEdge(edge);
          try { localStorage.setItem('daylight.app-tray-edge', edge); } catch { /* Keep the current selection. */ }
        }}
        onClose={closeSettings} calendars={calendar?.calendars} todaySettings={moduleSettings.agenda}
        layoutLocked={!saved || !connected || (saving && !settingsDraft)}
        onTodaySettingsChange={(agenda) => editSettings({ agenda })} />
      {wallView ? (
        <WallApps active={wallApp} onSwitch={switchWallApp} trayEdge={trayEdge} overlayRef={setWallOverlays}
          onSettings={openSettings} dashboard={dashboard} letterBoard={letterBoard}
          weather={<WeatherStationApp preferences={configuration.regionalPreferences} data={weather} active={wallApp === 'weather'} />}
          calendar={<CalendarApp active={wallApp === 'calendar'} preferences={configuration.regionalPreferences}
            settings={configuration.moduleSettings.agenda} />}
          home={<HomeApp onOpenCamera={frontDoor.open} snapshot={homeSnapshot} controls={home} preferences={configuration.regionalPreferences} />}
          sonos={sonosEnabled ? <Sonos {...sonos} /> : undefined}
          status={showStatus && wallApp !== 'dashboard' ? layoutStatus : undefined} keepDockOpen={settingsOpen} />
      ) : boardOpen ? letterBoard : (
        <main className="app">
          <header className="product">
            <i />Daylight <a href="/">Open wall view</a>
            <Button variant="quiet" onClick={() => { setArrangingDashboard(false); setBoardOpen(true); }}>Letter Board</Button>
            <Button variant="quiet" onClick={openSettings}><Settings size={17} aria-hidden="true" /> Settings</Button>
            {import.meta.env.DEV ? <a href="?view=modules">Module lab</a> : null}
          </header>
          {!arrangingDashboard && !settingsOpen && layoutStatus}
          <div className="demo" inert={layoutLocked}>
            {dashboard}
            <DashboardEditor configuration={configuration} onChange={edit} onReset={() => edit(defaultConfiguration)} />
          </div>
        </main>
      )}
    </>
  );
}
