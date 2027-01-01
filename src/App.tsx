import { WallStartup } from './components/WallStartup';
import { PartyWall } from './modules/photos/PartyWall';
import { WallNotifications } from './components/WallNotifications';
import { Photos } from './modules/photos/Photos';
import { usePhotos } from './modules/photos/usePhotos';
import type { PartyThemeId } from './domain/photos';
import { boardSelection, screenSaverPhotoUrl } from './domain/screenSaver';
import { WallScreenSaver } from './components/WallScreenSaver';
import { initialRetryMs } from './lib/useInitialRetry';
import { useWallIdle } from './lib/useWallIdle';
import { WallVideo } from './components/WallVideo';
import { DeliveryPanel } from './modules/home/DeliveryPanel';
import { FrontDoor } from './modules/home/FrontDoor';
import { useFrontDoor } from './modules/home/useFrontDoor';
import { defaultArrangeHoldMs, readArrangeHoldMs } from './domain/uiConfig';
import { HomeApp } from './modules/home/HomeApp';
import { defaultHomeSettings } from './modules/home/settings';
import { useHomeAssistant, useThermostatHistory } from './modules/home/useHomeAssistant';
import { CalendarApp } from './modules/calendar/CalendarApp';
import { useSonos } from './modules/sonos/useSonos';
import { Sonos } from './modules/sonos/Sonos';
import { useAppTray, type WallApp } from './components/useAppTray';
import { WallApps } from './components/WallApps';
import { SystemSettings } from './components/SystemSettings';
import { AdminUnlockDialog } from './components/AdminUnlockDialog';
import { useAdminAccess } from './components/useAdminAccess';
import { Button } from './ui/Controls';
import { appearanceKey, applyAccent, applyAppearance, readAppearance } from './ui/appearance';
import { applyTextSize, readTextSize, textSizeKey } from './ui/textSize';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Dashboard } from './components/Dashboard';
import { defaultConfiguration, readLayoutSnapshot, type DashboardConfiguration, type LayoutSnapshot } from './domain/dashboard';
import { visibleTodayEvents } from './modules/today/events';
import { nextTravelEvent } from './modules/today/travel';
import { useTravelEstimate } from './modules/today/useTravelEstimate';
import { useMeals } from './modules/meals/useMeals';
import { useCalendar } from './modules/today/useCalendar';
import { WeatherStationApp } from './modules/weather/WeatherStation';
import { useWeather } from './modules/weather/useWeather';
import { LetterBoard } from './modules/letter-board/LetterBoard';
import { loadConfiguration, saveConfiguration } from './lib/storage';

const onWall = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
const initialView = new URLSearchParams(window.location.search).get('view') ?? 'wall';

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

export function App({ mockWall = false, mockDeliveryAt, startup }: { startup?: HTMLElement; mockWall?: boolean; mockDeliveryAt?: number } = {}) {
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const [saverDialog, setSaverDialog] = useState<HTMLDialogElement | null>(null);
  const [wallOverlays, setWallOverlays] = useState<HTMLDivElement | null>(null);
  const [cached] = useState(() => mockWall ? defaultConfiguration : loadConfiguration());
  const [saved, setSaved] = useState<LayoutSnapshot | null>(null);
  const [draft, setDraft] = useState<{ configuration: DashboardConfiguration; revision: number } | null>(null);
  const [connected, setConnected] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<{ base: LayoutSnapshot; changes: SettingsChanges } | null>(null);
  const [settingsError, setSettingsError] = useState('');
  const { admin, prompt, setUnlocked } = useAdminAccess(saved?.requiresPin);
  const { requestUnlock: promptUnlock, unlocked } = admin;
  const tray = useAppTray(!mockWall);
  const [wallApp, setWallApp] = useState<WallApp>(initialView === 'board' ? 'letter-board' : initialView === 'photos' || initialView === 'weather' || initialView === 'calendar' || initialView === 'home' || initialView === 'tic-tac-toe' || initialView === 'four-in-a-row' || initialView === 'shuffleboard' || initialView === 'plinko' || initialView === 'trivia' || initialView === 'one-second' || initialView === 'boxing' || initialView === 'whiteboard' ? initialView : 'dashboard');

  const [sonosConfig, setSonosConfig] = useState<'loading' | 'enabled' | 'disabled' | 'unavailable'>('loading');
  const sonosEnabled = sonosConfig === 'enabled';

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function loadSonos(retry: boolean) {
      try {
        const response = await fetch('/api/sonos?config', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (response.status >= 500) throw new Error('Sonos configuration unavailable.');
        const enabled = response.ok && (await response.json()).enabled === true;
        if (controller.signal.aborted) return;
        setSonosConfig(enabled ? 'enabled' : 'disabled');
        if (enabled && initialView === 'sonos') setWallApp('sonos');
      } catch {
        if (controller.signal.aborted) return;
        if (retry) timer = setTimeout(() => loadSonos(false), initialRetryMs);
        else setSonosConfig('unavailable');
      }
    }
    void loadSonos(true);
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);

  const [arrangeHoldMs, setArrangeHoldMs] = useState(defaultArrangeHoldMs);
  const [phoneAddresses, setPhoneAddresses] = useState<string[]>();
  const uiConfigLoaded = useRef(false);
  const [uiConfig, setUiConfig] = useState('loading');
  const [layoutFailed, setLayoutFailed] = useState(false);
  useEffect(() => {
    if (!settingsOpen && uiConfigLoaded.current) return;
    const controller = new AbortController();
    void fetch('/api/ui-config', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) })
      .then(async (response) => response.ok ? await response.json() as { arrangeHoldMs?: unknown; phoneConsole?: string[] } : undefined)
      .then((config) => {
        if (controller.signal.aborted) return;
        if (!config) return setUiConfig('offline');
        uiConfigLoaded.current = true;
        setUiConfig('ready');
        setArrangeHoldMs(readArrangeHoldMs(config.arrangeHoldMs));
        setPhoneAddresses(config.phoneConsole);
      })
      .catch(() => { if (!controller.signal.aborted) setUiConfig('offline'); });
    return () => controller.abort();
  }, [settingsOpen]);

  const baseConfiguration = draft?.configuration ?? saved?.configuration ?? cached;
  const configuration = settingsDraft
    ? { ...baseConfiguration, moduleSettings: { ...baseConfiguration.moduleSettings, ...settingsDraft.changes } }
    : baseConfiguration;
  const moduleSettings = { ...(saved?.configuration ?? cached).moduleSettings, ...settingsDraft?.changes };
  const needsSettingsPin = !!saved?.requiresPin && !unlocked;
  const frontDoor = useFrontDoor(!mockWall, mockDeliveryAt);
  const applied = saved?.configuration ?? cached;
  const [party, setParty] = useState<boolean | PartyThemeId>(() => onWall && !mockWall && localStorage.getItem('daylight.party') === 'on');
  const [firstPartyPhoto, setFirstPartyPhoto] = useState<string>();
  const screenSaver = party ? undefined : applied.screenSaver;
  const durationMs = typeof screenSaver?.notificationSeconds === 'number' ? screenSaver.notificationSeconds * 1000 : undefined;
  const deliveryNotice = frontDoor.status.delivery?.notice;
  const idle = useWallIdle(
    !mockWall && onWall && screenSaver?.enabled ? screenSaver.delayMinutes * 60_000 : undefined,
    screenSaver?.showNotifications ? undefined : deliveryNotice && deliveryNotice + (durationMs ?? 10_000),
  );
  const wallVisible = !party && !idle.active;
  const notificationsVisible = wallVisible || !!screenSaver?.showNotifications;
  const weather = useWeather(wallVisible);
  const homeVisible = wallVisible && (wallApp === 'home' || (wallApp === 'dashboard'
    && configuration.modules.some(({ id, enabled }) => id === 'home' && enabled)));
  const home = useHomeAssistant(homeVisible || settingsOpen);
  const homeSnapshot = home.snapshot;
  const homeSettings = configuration.moduleSettings.home ?? (homeSnapshot?.status === 'ready'
    ? defaultHomeSettings(homeSnapshot.readings, homeSnapshot.lights) : undefined);
  const thermostatId = homeSettings?.showThermostatHistory !== false && homeSnapshot?.status === 'ready'
    ? homeSnapshot.readings.find(({ id, kind }) => id === homeSettings?.readingId && kind === 'thermostat')?.id : undefined;
  const thermostatHistory = useThermostatHistory(thermostatId, homeVisible);
  const player = useSonos(notificationsVisible && sonosEnabled, wallVisible && wallApp === 'sonos');
  const dashboardActive = !!saved && wallVisible && wallApp === 'dashboard';
  const showCountdown = !!saved && configuration.modules.some(({ id, enabled }) => id === 'countdown' && enabled);
  const [choosingWallpaper, setChoosingWallpaper] = useState(false);
  const wallpaper = applied.wallAppearance?.wallpaper;
  const photosActive = wallVisible && wallApp === 'photos';
  const showPhotos = dashboardActive && configuration.modules.some(({ id, enabled }) => id === 'photos' && enabled);
  const photos = usePhotos(party === true ? 2000 : photosActive ? 3000 : showPhotos ? 'dashboard'
    : (dashboardActive && wallpaper) || (wallVisible && choosingWallpaper) ? 30000 : undefined);
  const liveParty = photos.library?.party;
  const showMeals = dashboardActive && configuration.modules.some(({ id, enabled }) => id === 'meals' && enabled);
  const meals = useMeals(configuration.regionalPreferences.timeZone, showMeals, configuration.moduleSettings.agenda);
  const calendarActive = settingsOpen || (!!saved && (notificationsVisible || screenSaver?.style === 'clock'));
  const { calendar: calendarSnapshot, countdown, dismissReminder } = useCalendar(configuration.regionalPreferences.timeZone,
    calendarActive, dashboardActive && showCountdown, !!saved);
  const calendar = calendarSnapshot.data.status === 'demo' ? undefined : calendarSnapshot;
  const travelEnabled = configuration.moduleSettings.agenda.showTravelEstimates !== false
    && configuration.modules.some(({ id, enabled }) => id === 'agenda' && enabled);
  const travelEvent = notificationsVisible && !draft && saved && calendar?.data.status === 'ready'
    && travelEnabled && calendar.travelCalendars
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

  function switchWallApp(app: WallApp) {
    const url = new URL(window.location.href);
    url.searchParams.set('view', app === 'letter-board' ? 'board' : app === 'dashboard' ? 'wall' : app);
    window.history.replaceState(null, '', url);
    setWallApp(app);
  }

  // An update started on a phone replaces the server while the kiosk stays open.
  const deferReload = useRef(false);
  useLayoutEffect(() => {
    deferReload.current = !!(draft || settingsDraft || saving || settingsOpen);
  }, [draft, settingsDraft, saving, settingsOpen]);

  useEffect(() => {
    if (saving) return;
    const loadedScript = document.querySelector('script[type="module"][src]')?.getAttribute('src');
    const controller = new AbortController();
    let layoutTag: string | null = null;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch('/api/layout', {
          headers: layoutTag ? { 'If-None-Match': layoutTag } : undefined,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (controller.signal.aborted) return;
        const script = response.headers.get('X-Daylight-Script');
        if ((response.ok || response.status === 304) && loadedScript && script && script !== loadedScript
          && !mockWall && !deferReload.current
          && !document.querySelector('dialog[open], .sonos-arrange, .wall-preview.arranging, .letter-board-view[data-editing="true"]')) {
          window.location.reload();
          return;
        }
        if (response.status === 304) {
          setConnected(true);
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
        if (!controller.signal.aborted) {
          setConnected(false);
          setLayoutFailed(true);
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 1000);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [saving, mockWall]);

  useEffect(() => {
    if (saved && !mockWall) saveConfiguration(saved.configuration);
  }, [saved, mockWall]);

  const wallAppearance = (saved?.configuration ?? cached).wallAppearance;
  useEffect(() => {
    function apply() {
      applyAccent(wallAppearance?.accent);
      applyAppearance(wallAppearance?.theme ?? readAppearance());
      applyTextSize(wallAppearance?.textSize ?? readTextSize());
    }
    function sync(event: StorageEvent) {
      if (event.key === appearanceKey || event.key === textSizeKey || event.key === null) apply();
    }
    apply();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [wallAppearance?.accent, wallAppearance?.theme, wallAppearance?.textSize]);

  function edit(next: DashboardConfiguration, baseRevision?: number) {
    if (saving || !saved) return;
    setError('');
    setDraft((current) => ({ configuration: next, revision: current?.revision ?? baseRevision ?? saved.revision }));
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
    // Coalesce consecutive settings edits while keeping writes serialized.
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
  }, [settingsDraft, connected, saving, needsSettingsPin, setUnlocked]);

  async function apply(change = draft) {
    if (!change || !connected || saving || conflict || settingsDraft) return;
    setSaving(true);
    setError('');
    try {
      const result = await saveLayout(change);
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

  const library = applied.moduleSettings.sonos?.library;
  const sonos = {
    ...player,
    favorites: {
      ...player.favorites,
      library: {
        revision: saved?.revision ?? -1, saved: library,
        locked: layoutLocked || !connected || !!draft || !!settingsDraft,
        error: error || (!connected ? 'Waiting for the shared layout.' : undefined),
        apply(next: import('./modules/sonos/library').Library, done: () => void) {
          if (!saved) return;
          const finish = async () => {
            const settings = applied.moduleSettings;
            const configuration = { ...applied, moduleSettings: { ...settings, sonos: { ...settings.sonos, library: next } } };
            if (await apply({ revision: saved.revision, configuration })) done();
          };
          if (needsSettingsPin) promptUnlock(() => void finish());
          else void finish();
        },
      },
    },
  };

  function renderSettingsStatus() {
    const message = settingsError || (!connected ? 'Connecting to the shared layout…' : '');
    if (settingsDraft && needsSettingsPin) return <div className="layout-sync">
      <Button onClick={() => promptUnlock()}>Unlock to save</Button>
    </div>;
    return message ? <div className="layout-sync" role="status">{message}</div> : undefined;
  }

  function renderLayoutStatus(onFinish?: () => void) {
    if (saving && draft && !settingsDraft) return <div className="layout-sync" role="status">Saving…</div>;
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
      as="section"
      settings={configuration.moduleSettings.letterBoard}
      revision={draft?.revision ?? saved?.revision}
      screenSaverIds={boardSelection(applied.moduleSettings.letterBoard, screenSaver?.boardSource)?.presetIds}
      canEdit={!layoutLocked}
      status={wallApp === 'letter-board' && showStatus && <div className="wall-edit-overlay wall-layout-status">{layoutStatus}</div>}
      onChange={(letterBoard, baseRevision) => {
        if (!saved || saving) return;
        const next = { ...configuration, moduleSettings: { ...configuration.moduleSettings, letterBoard } };
        edit(next, baseRevision);
        // Keep the shared review flow for other pending edits and stale or offline drafts.
        if (draft || settingsDraft || !connected || baseRevision !== undefined) return;
        admin.authorize(() => void apply({ configuration: next, revision: saved.revision }));
      }}
    />
  );
  async function changeParty(theme: PartyThemeId | false) {
    if (!await photos.changeParty(theme)) return;
    showParty(theme !== false);
  }

  function showParty(visible: boolean, photoId?: string) {
    if (visible) localStorage.setItem('daylight.party', 'on');
    else localStorage.removeItem('daylight.party');
    setFirstPartyPhoto(photoId);
    setParty(visible);
    setWallApp('photos');
  }

  const launch = startup && <WallStartup host={startup} services={{
    Dashboard: saved ? 'ready' : layoutFailed ? 'offline' : 'loading',
    Settings: uiConfig,
    Camera: frontDoor.configStatus,
    Weather: wallVisible && weather.status,
    Home: homeVisible && (homeSnapshot?.status ?? 'loading'),
    Sonos: sonosEnabled && notificationsVisible ? player.state?.status ?? 'loading' : sonosConfig,
    Calendar: calendarActive && calendarSnapshot.data.status,
    Countdown: calendarActive && dashboardActive && showCountdown && countdown.data.status,
    Photos: (!!party || photosActive || showPhotos || (dashboardActive && !!wallpaper))
      && (photos.error ? 'offline' : photos.library ? 'ready' : 'loading'),
    Meals: showMeals && (meals ? 'ready' : 'loading'),
  }} />;

  if (party) return <>
    {launch}
    <AdminUnlockDialog prompt={prompt} touch />
    <PartyWall previewTheme={party === true ? undefined : party} firstPhoto={firstPartyPhoto} library={photos.library} addresses={phoneAddresses} error={photos.error}
      timeZone={applied.regionalPreferences.timeZone} pending={photos.pending}
      onBackground={() => admin.authorize(() => showParty(false), true)}
      onEnd={() => party !== true ? setParty(false) : admin.authorize(() => void changeParty(false), true)} />
  </>;

  const dashboard = (
    <Dashboard prepareBriefing={dashboardActive && !mockWall && !draft && !settingsOpen} weather={weather} home={homeSnapshot} homeControls={home} frontDoor={frontDoor} thermostatHistory={thermostatHistory}
      photos={{ ids: photos.library?.photos, failed: !!photos.error,
        party: liveParty && { theme: liveParty.theme, started: liveParty.started, photos: liveParty.photos } }}
      onOpenPhotos={photoId => liveParty && !photos.error ? showParty(true, photoId) : switchWallApp('photos')}
      onOpenHome={() => switchWallApp('home')}
      sonos={sonosConfig === 'loading' ? undefined : sonosConfig === 'enabled' ? sonos.dashboard : { status: sonosConfig }}
      sonosControls={sonosEnabled ? sonos : undefined}
      onOpenSonos={sonosEnabled ? () => switchWallApp('sonos') : undefined}
      configuration={configuration} meals={meals} calendar={calendar} countdown={countdown.data.status === 'demo' ? undefined : countdown} travel={travel}
      onChange={edit}
      onOpenWeather={() => switchWallApp('weather')}
      onOpenCalendar={() => switchWallApp('calendar')}
      layoutLocked={layoutLocked} wall arrangeHoldMs={arrangeHoldMs} overlayHost={wallApp === 'dashboard' ? wallOverlays : null}
      renderTrayActions={draft && !settingsOpen ? renderLayoutStatus : undefined}
      status={wallApp === 'dashboard' && showStatus ? layoutStatus : undefined} />
  );

  return (
    <>
      {launch}
      {!mockWall && <WallVideo blocked={settingsOpen || !!frontDoor.view} onOpen={idle.dismiss} />}
      {frontDoor.view && <FrontDoor mock={mockWall} ringing={frontDoor.view.ringing} onClose={frontDoor.close}>
        {frontDoor.status.delivery && <DeliveryPanel delivery={frontDoor.status.delivery} preferences={applied.regionalPreferences}
          collect={frontDoor.collect} failed={frontDoor.failed} offline={frontDoor.status.offline} />}
      </FrontDoor>}
      <AdminUnlockDialog prompt={prompt} touch onCancel={() => setSettingsDraft(null)} />
      <SystemSettings wallpaperSource={{ ids: photos.library?.photos, error: photos.error, setActive: setChoosingWallpaper }}
        agenda={{ calendar: calendarSnapshot, settings: moduleSettings.agenda }} admin={admin} phoneAddresses={phoneAddresses} open={settingsOpen}
        preferences={configuration.regionalPreferences} dialogRef={settingsDialog}
        layoutStatus={settingsOpen ? renderSettingsStatus() : undefined}
        savingSettings={settingsOpen && !!settingsDraft && !needsSettingsPin && connected}
        homeSnapshot={homeSnapshot} homeSettings={moduleSettings.home}
        onHomeSettingsChange={(home) => editSettings({ home })}
        sonosSettings={moduleSettings.sonos}
        onSonosSettingsChange={(sonos) => editSettings({ sonos })}
        tray={tray}
        onClose={closeSettings}
        layoutLocked={!saved || !connected || (saving && !settingsDraft)}
        onTodaySettingsChange={(agenda) => editSettings({ agenda })} />
      {notificationsVisible && !draft && !settingsOpen && !frontDoor.view && saved &&
        <WallNotifications dismissReminder={dismissReminder} overlayHost={idle.active ? saverDialog : null} durationMs={durationMs}
          delivery={frontDoor.status.delivery} onCamera={frontDoor.open} persist={!mockWall} calendar={calendar} preferences={applied.regionalPreferences}
          sonos={wallVisible && wallApp === 'sonos' ? undefined : sonos.state} travel={travel} travelEnabled={travelEnabled} />}
      <WallApps wallpaper={wallpaper && photos.library?.photos.includes(wallpaper.photoId) ? wallpaper : undefined}
        admin={mockWall || draft ? undefined : admin} transition={wallAppearance?.appTransition} active={wallApp} onSwitch={switchWallApp} overlayRef={setWallOverlays}
        tray={tray} paused={!wallVisible} appClock={wallAppearance?.appClock} preferences={applied.regionalPreferences}
        onSettings={openSettings} dashboard={dashboard} letterBoard={letterBoard}
        photos={<Photos {...photos} addresses={phoneAddresses}
          onPreview={setParty}
          onResume={() => showParty(true)}
          onEnd={() => admin.authorize(() => void changeParty(false), true)}
          partySetup={mockWall || !onWall ? 'Start a live party on the Pi wall.' : !saved ? 'Waiting for the Pi connection.'
            : !saved.requiresPin ? 'Set an edit PIN and enable phone access on the Pi to start a live party.'
            : 'No phone address is available. Connect the Pi to your network and enable LAN access to start a live party.'}
          onParty={!mockWall && saved?.requiresPin && phoneAddresses?.length ? theme => void changeParty(theme) : undefined} />}
        weather={<WeatherStationApp preferences={configuration.regionalPreferences} data={weather} active={wallVisible && wallApp === 'weather'} />}
        calendar={<CalendarApp agenda={calendarSnapshot} active={wallVisible && wallApp === 'calendar'} preferences={configuration.regionalPreferences}
          settings={configuration.moduleSettings.agenda} weather={weather} persistView={!mockWall} />}
        home={<HomeApp door={frontDoor} snapshot={homeSnapshot} settings={homeSettings}
          thermostatHistory={thermostatHistory} controls={home} preferences={configuration.regionalPreferences} />}
        sonos={sonosEnabled ? <Sonos {...sonos} showSleeves={moduleSettings.sonos?.showSleeves} /> : undefined}
        status={showStatus && wallApp !== 'dashboard' && wallApp !== 'letter-board' ? layoutStatus : undefined} keepDockOpen={settingsOpen} />
      {idle.active && screenSaver && <WallScreenSaver onDialog={setSaverDialog} style={screenSaver.style} triviaTopics={screenSaver.triviaTopics} photoSources={screenSaver.photoIds.map(screenSaverPhotoUrl)}
        board={applied.moduleSettings.letterBoard} boardSource={screenSaver.boardSource} protection={screenSaver.protection} shufflePhotos={screenSaver.shufflePhotos}
        preferences={applied.regionalPreferences} showClock={screenSaver.showClock}
        agenda={{ calendar: calendarSnapshot, settings: applied.moduleSettings.agenda }} dismiss={idle.dismiss} />}
    </>
  );
}
