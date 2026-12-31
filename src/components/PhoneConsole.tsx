import { GuestWifiSettings } from './GuestWifi';
import { HelpGuide } from '../help/HelpGuide';
import { Skeleton } from '../ui/Skeleton';
import { AboutDaylight } from './AboutDaylight';
import {
  Activity, Bell, BellRing, ChevronLeft, ChevronRight, CloudDownload, Cpu, Globe, Images, Info, LayoutGrid,
  List, Lock, Monitor, Moon, Plug, Power, RotateCw, Server, SlidersHorizontal, Smartphone, Tv, Wifi, Volume2, Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../ui/Controls';
import { Panel } from '../ui/Panel';
import { SettingChoices } from '../ui/SettingChoices';
import { ActivityList } from './ActivityList';
import { ReleaseControls, UpdateBadge } from './AdminSettings';
import { useSoftwareUpdate } from './useSoftwareUpdate';
import { AdminUnlockDialog } from './AdminUnlockDialog';
import { SystemPreferences } from './SystemPreferences';
import { ScreenSaverSettings } from './ScreenSaverSettings';
import { FamilyProfiles } from './FamilyProfiles';
import { CalendarSettings } from './CalendarSettings';
import { ServerSetup } from './ServerSetup';
import { WallAudioControl } from './WallAudioControl';
import { OrientationControl } from './OrientationControl';
import { ShutdownControl, type ShutdownStatus } from './ShutdownControl';
import { useAdminAccess, type AdminControls } from './useAdminAccess';
import { PhonePartyAlbums } from '../modules/photos/PartyAlbums';
import { PhotoUpload } from '../modules/photos/PhotoUpload';
import { VideoRemoteControls } from './VideoRemote';
import { HomeScreenPrompt } from './HomeScreenPrompt';
import { usePhoneInstall } from './usePhoneInstall';
import { PhonePreferences } from './PhonePreferences';
import './phone-console.css';

const pages = [
  { id: 'overview', label: 'Overview', Icon: LayoutGrid },
  { id: 'configuration', label: 'Settings', Icon: SlidersHorizontal },
  { id: 'activity', label: 'Activity', Icon: Activity },
  { id: 'video', label: 'Video', Icon: Tv },
] as const;
const overviewTopics = [
  { id: 'update', label: 'Software update', Icon: CloudDownload },
  { id: 'service', label: 'Daylight service', Icon: Server },
  { id: 'power', label: 'Raspberry Pi', Icon: Power },
  { id: 'about', label: 'About', Icon: Info },
] as const;
const settingsGroups = [
  { label: 'Personal', items: [
    { id: 'phone', label: 'This phone', Icon: Smartphone },
    { id: 'family', label: 'Family', Icon: Users },
    { id: 'regional', label: 'Regional settings', Icon: Globe },
  ] },
  { label: 'Wall', items: [
    { id: 'display', label: 'Wall display', Icon: Monitor },
    { id: 'notifications', label: 'Notifications', Icon: BellRing },
    { id: 'audio', label: 'Sound & Bluetooth', Icon: Volume2 },
    { id: 'saver', label: 'Screen saver', Icon: Moon },
    { id: 'photos', label: 'Photos', Icon: Images },
  ] },
  { label: 'System', items: [
    { id: 'wifi', label: 'Guest Wi-Fi', Icon: Wifi },
    { id: 'integrations', label: 'Integrations', Icon: Plug },
  ] },
] as const;
type TopicItem = typeof overviewTopics[number] | typeof settingsGroups[number]['items'][number];
type Topic = TopicItem['id'];

const activityViews = [
  { value: 'log', label: 'General log', icon: <List size={19} /> },
  { value: 'events', label: 'Events', icon: <Bell size={19} /> },
] as const;

type SystemInfo = ShutdownStatus & {
  version?: string;
  restartEnabled: boolean;
  nodeVersion?: string;
  platform?: string;
  architecture?: string;
  residentBytes?: number;
};

function formatUptime(startedAt: number) {
  const minutes = Math.max(0, Math.floor((Date.now() - startedAt) / 60_000));
  if (minutes < 1) return 'Less than a minute';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
}

function Brand() {
  return <div className="phone-brand">
    <img src="/assets/horizon.svg" width="42" height="42" alt="" />
    <div><h1>Daylight</h1><p>System console</p></div>
  </div>;
}

export function PhoneConsole() {
  const installation = usePhoneInstall();
  const { admin, checked, prompt, setUnlocked } = useAdminAccess();
  const { configured, unlocked, requestUnlock } = admin;
  useEffect(() => {
    if (checked && configured && !unlocked) requestUnlock();
  }, [checked, configured, unlocked, requestUnlock]);

  return <>
    <link rel="manifest" href="/console.webmanifest" />
    {checked && configured && unlocked ? <UnlockedConsole installation={installation} admin={admin} setUnlocked={setUnlocked} /> :
      <main className="phone-console">
        <header className="phone-console-header"><Brand /></header>
        <Panel className="phone-console-panel">
          {!checked ? <Skeleton label="Checking access" /> : configured
            ? <Button variant="primary" onClick={() => requestUnlock()}>Unlock with PIN</Button>
            : <p>Set an edit PIN on the Pi to enable the phone console.</p>}
        </Panel>
      </main>}
    <AdminUnlockDialog prompt={prompt} />
  </>;
}

function UnlockedConsole({ admin, setUnlocked, installation }: {
  installation: ReturnType<typeof usePhoneInstall>;
  admin: AdminControls;
  setUnlocked: (unlocked: boolean) => void;
}) {
  const [page, setPage] = useState<(typeof pages)[number]['id']>('overview');
  const [topic, setTopic] = useState<Topic>();
  const [system, setSystem] = useState<SystemInfo>();
  const powerPending = system?.shutdownPending || system?.rebootPending;
  const [connected, setConnected] = useState<boolean>();
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [sendingRestart, setSendingRestart] = useState(false);
  const [restart, setRestart] = useState<{ previousStart: number; deadline: number }>();
  const [restartStatus, setRestartStatus] = useState('');
  const update = useSoftwareUpdate(page === 'overview' && topic !== 'about', admin);
  const updating = update.busy;
  const [activityMode, setActivityMode] = useState<'events' | 'log'>('log');

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const response = await fetch('/api/system?view=manage', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]) });
        if (response.status === 401 && !controller.signal.aborted) { setUnlocked(false); return; }
        if (!response.ok) throw new Error('Daylight is unavailable.');
        const current = await response.json() as SystemInfo;
        if (controller.signal.aborted) return;
        setSystem(current);
        setConnected(true);
        if (restart && current.startedAt !== restart.previousStart) {
          setRestart(undefined);
          setRestartStatus('Daylight is back online.');
          return;
        }
      } catch {
        if (!controller.signal.aborted) setConnected(false);
      }
      if (controller.signal.aborted) return;
      if (restart && Date.now() >= restart.deadline) {
        setRestart(undefined);
        setRestartStatus('Could not confirm the restart. Check the connection to your Pi.');
        return;
      }
      timer = setTimeout(check, restart ? 1000 : 15000);
    }
    void check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [restart, setUnlocked]);

  function navigate(next: typeof page, detail?: Topic) {
    setPage(next);
    setTopic(detail);
    setConfirmRestart(false);
    document.scrollingElement?.scrollTo(0, 0);
  }

  function topicMenu(label: string, items: readonly TopicItem[]) {
    return <Panel as="section" className="phone-console-panel phone-topic-menu" key={label}>
      <h2>{label}</h2>
      {items.map(({ id, label, Icon }) => (
        <Button key={id} variant="quiet" onClick={() => navigate(page, id)}>
          <Icon size={20} aria-hidden="true" />{label}
          {id === 'update' && update.available && <UpdateBadge />}
          <ChevronRight size={18} aria-hidden="true" />
        </Button>
      ))}
    </Panel>;
  }

  async function requestRestart() {
    if (sendingRestart || restart || updating || !system) return;
    setSendingRestart(true);
    setRestartStatus('');
    try {
      const response = await fetch('/api/restart', { method: 'POST', signal: AbortSignal.timeout(5000) });
      if (response.status === 401) { admin.authorize(() => void requestRestart(), true); return; }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not restart Daylight.');
      setConfirmRestart(false);
      setRestart({ previousStart: result.startedAt, deadline: Date.now() + 30_000 });
    } catch (error) {
      setRestartStatus(error instanceof Error ? error.message : 'Could not restart Daylight.');
    } finally {
      setSendingRestart(false);
    }
  }

  return (
    <main className="phone-console">
      <header className="phone-console-header">
        <Brand />
        <HelpGuide />
        <Button variant="quiet" shape="circle" aria-label="Lock Daylight" title="Lock Daylight"
          onClick={admin.lock}><Lock size={19} aria-hidden="true" /></Button>
      </header>
      {admin.error && <p role="alert" className="phone-console-error">{admin.error}</p>}
      <nav className="phone-console-nav" aria-label="System console">
        {pages.map(({ id, label, Icon }) => (
          <Button key={id} variant={page === id ? 'soft' : 'quiet'} aria-current={page === id ? 'page' : undefined}
            onClick={() => navigate(id)}>
            <Icon size={22} aria-hidden="true" /> {label}
          </Button>
        ))}
      </nav>

      {topic && <Button className="phone-topic-back" variant="quiet" autoFocus onClick={() => navigate(page)}>
        <ChevronLeft size={20} aria-hidden="true" />Back to {page === 'overview' ? 'Overview' : 'Settings'}
      </Button>}
      {page === 'overview' && !topic && <>
        <HomeScreenPrompt scope="console" installation={installation} />
        <Panel as="section" className="phone-console-panel" aria-labelledby="system-status-heading">
          <header>
            <h2 id="system-status-heading"><Cpu aria-hidden="true" />System status</h2>
            <span className="phone-console-status" data-online={connected === true && !restart} role="status">
              {restart ? 'Restarting' : connected === undefined ? 'Connecting' : connected ? 'Online' : 'Offline'}
            </span>
          </header>
          {connected === undefined ? <Skeleton label="Loading system status" /> : <dl className="phone-console-details">
            <div><dt>Installed version</dt><dd>{system ? system.version || 'Development build' : 'Unavailable'}</dd></div>
            {system && <div><dt>Service uptime</dt><dd>{connected ? formatUptime(system.startedAt) : 'Unavailable'}</dd></div>}
            {system?.nodeVersion && <div><dt>Node.js</dt><dd>{system.nodeVersion}</dd></div>}
            {system?.platform && <div><dt>Platform</dt><dd>{system.platform} · {system.architecture}</dd></div>}
            {system?.residentBytes !== undefined && <div><dt>Service memory</dt><dd>{Math.round(system.residentBytes / 1024 ** 2)} MiB</dd></div>}
          </dl>}
        </Panel>
        {topicMenu('System', overviewTopics)}
      </>}
      {topic === 'about' && <Panel as="section" className="phone-console-panel">
        <h2>About</h2>
        <AboutDaylight installedVersion={system?.version} />
      </Panel>}
      {topic === 'update' && <Panel as="section" className="phone-console-panel" aria-labelledby="system-software-heading">
        <h2 id="system-software-heading"><CloudDownload aria-hidden="true" />Software update</h2>
        <ReleaseControls admin={admin} installedVersion={system?.version} restarting={sendingRestart || !!restart || powerPending} update={update} />
      </Panel>}
      {topic === 'service' && <Panel as="section" className="phone-console-panel" aria-labelledby="system-service-heading">
        <h2 id="system-service-heading"><Server aria-hidden="true" />Daylight service</h2>
        {confirmRestart ? <div className="phone-console-actions">
          <p>The wall display will briefly disconnect.</p>
          <Button disabled={sendingRestart} onClick={() => setConfirmRestart(false)}>Cancel</Button>
          <Button variant="primary" disabled={sendingRestart || !connected || updating || powerPending}
            onClick={() => admin.authorize(() => void requestRestart())}>Confirm restart</Button>
        </div> : <Button disabled={!system?.restartEnabled || !connected || !!restart || updating || powerPending}
          onClick={() => { setConfirmRestart(true); setRestartStatus(''); }}>
          <RotateCw size={18} aria-hidden="true" /> Restart Daylight
        </Button>}
        {system && !system.restartEnabled && <p>Restart is available on a packaged Pi installation.</p>}
        {(restart || restartStatus) && <p role="status">{restart ? 'Waiting for Daylight to reconnect…' : restartStatus}</p>}
      </Panel>}
      {topic === 'power' && <Panel as="section" className="phone-console-panel" aria-labelledby="system-power-heading">
        <h2 id="system-power-heading"><Power aria-hidden="true" />Raspberry Pi</h2>
        <ShutdownControl admin={admin} disabled={!connected || sendingRestart || !!restart || updating} phoneStatus={{ system, connected }} />
      </Panel>}

      {page === 'configuration' && !topic && settingsGroups.map(({ label, items }) => topicMenu(label, items))}
      {topic === 'phone' && <PhonePreferences {...installation} />}
      {topic === 'family' && <Panel as="section" className="phone-console-panel" aria-labelledby="family-heading">
        <h2 id="family-heading">Family</h2>
        <FamilyProfiles setUnlocked={setUnlocked} />
      </Panel>}
      {topic === 'regional' && <Panel as="section" className="phone-console-panel" aria-labelledby="system-regional-heading">
        <h2 id="system-regional-heading">Regional settings</h2>
        <SystemPreferences admin={admin} />
      </Panel>}
      {topic === 'display' && <Panel as="section" className="phone-console-panel">
        <h2>Wall display</h2>
        <OrientationControl admin={admin} />
      </Panel>}
      {topic === 'audio' && <Panel as="section" className="phone-console-panel">
        <h2>Sound &amp; Bluetooth</h2>
        <WallAudioControl admin={admin} />
      </Panel>}
      {topic === 'wifi' && <Panel as="section" className="phone-console-panel">
        <h2>Guest Wi-Fi</h2>
        <GuestWifiSettings admin={admin} />
      </Panel>}
      {topic === 'photos' && <Panel as="section" className="phone-console-panel">
        <h2>Photos</h2>
        <PhotoUpload />
        <PhonePartyAlbums />
      </Panel>}
      {topic === 'notifications' && <Panel as="section" className="phone-console-panel" aria-labelledby="notifications-heading">
        <h2 id="notifications-heading">Notifications</h2>
        <SystemPreferences admin={admin} section="notifications" />
      </Panel>}
      {topic === 'saver' && <Panel as="section" className="phone-console-panel" aria-labelledby="system-screen-saver-heading">
        <h2 id="system-screen-saver-heading">Screen saver</h2>
        <ScreenSaverSettings admin={admin} />
      </Panel>}
      {topic === 'integrations' && <Panel as="section" className="phone-console-panel" aria-labelledby="system-setup-heading">
        <h2 id="system-setup-heading">Integrations</h2>
        <CalendarSettings admin={admin} />
        <ServerSetup admin={admin} phone system={connected === false ? null : system} />
      </Panel>}

      {page === 'activity' && <Panel as="section" className="phone-console-panel" aria-labelledby="system-activity-heading">
        <h2 id="system-activity-heading">Activity</h2>
        <SettingChoices label="Activity view" value={activityMode} options={activityViews} onChange={setActivityMode} />
        <ActivityList mode={activityMode} authorize={admin.authorize} />
      </Panel>}
      {page === 'video' && <VideoRemoteControls setUnlocked={setUnlocked} />}
    </main>
  );
}
