import { GuestWifiSettings } from './GuestWifi';
import { AppTraySettings } from './AppTraySettings';
import type { AppTray } from './useAppTray';
import type { ClockAgenda } from './clockAgenda';
import { CastSettings } from './CastSettings';
import { useWallSystem } from './useWallSystem';
import { AboutDaylight } from './AboutDaylight';
import { Skeleton } from '../ui/Skeleton';
import { KioskControl } from './KioskControl';
import { PhoneConsoleAccess } from './PhoneConsoleAccess';
import { WallAudioControl } from './WallAudioControl';
import { OrientationControl } from './OrientationControl';
import { ShutdownControl } from './ShutdownControl';
import { AppLock, ReleaseControls, UpdateBadge } from './AdminSettings';
import { useSoftwareUpdate } from './useSoftwareUpdate';
import type { AdminControls } from './useAdminAccess';
import { AppWindow, Bell, BellRing, Dock, CalendarDays, CloudDownload, House, Info, List, Monitor, Moon, Music2, Power, RotateCw, Server, Settings, Shield, Wifi, Volume2, Smartphone, Video } from 'lucide-react';
import { useId, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { moduleCatalog } from '../domain/moduleCatalog';
import type { RegionalPreferences, SonosSettings } from '../domain/dashboard';
import type { TodaySettings } from '../modules/today/settings';
import { TodaySettingsFields } from '../modules/today/TodaySettingsFields';
import { HelpGuide } from '../help/HelpGuide';
import { Button, DialogCloseButton, Select } from '../ui/Controls';
import { SettingChoices } from '../ui/SettingChoices';
import { HomeSettingsFields } from '../modules/home/HomeSettingsFields';
import type { HomeSettings } from '../modules/home/settings';
import type { HomeSnapshot } from '../modules/home/types';
import { DialogPanel } from '../ui/Panel';
import { ActivityList } from './ActivityList';
import { ServerSetup } from './ServerSetup';
import type { WallpaperSource } from './WallpaperSettings';
import { SystemPreferences } from './SystemPreferences';
import { ScreenSaverSettings } from './ScreenSaverSettings';

const onWall = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
const groups = [
  { label: 'Wall', items: [
    { id: 'appearance', label: 'Appearance', title: 'Appearance', Icon: Monitor },
    { id: 'tray', label: 'App Tray', title: 'App Tray', Icon: Dock },
    { id: 'orientation', label: 'Wall display', title: 'Wall display', Icon: RotateCw },
    { id: 'notifications', label: 'Notifications', title: 'Notifications', Icon: BellRing },
    { id: 'audio', label: 'Sound & Bluetooth', title: 'Sound & Bluetooth', Icon: Volume2 },
    { id: 'screen-saver', label: 'Screen saver', title: 'Screen saver', Icon: Moon },
    { id: 'browser', label: 'Browser', title: 'Browser', Icon: AppWindow },
  ] },
  { label: 'Modules', items: [
    { id: 'agenda', label: moduleCatalog.agenda.label, title: 'Calendar settings', Icon: CalendarDays },
    { id: 'home', label: 'Indoor climate & lights', title: 'Indoor climate & lights settings', Icon: House },
    { id: 'sonos', label: 'Sonos', title: 'Sonos settings', Icon: Music2 },
  ] },
  { label: 'Access & remotes', items: [
    { id: 'wifi', label: 'Guest Wi-Fi', title: 'Guest Wi-Fi', Icon: Wifi },
    { id: 'lock', label: 'App lock', title: 'App lock', Icon: Shield },
    { id: 'phone', label: 'Phone console', title: 'Phone console', Icon: Smartphone },
    { id: 'video', label: 'Video', title: 'Video', Icon: Video },
  ] },
  { label: 'Activity', items: [
    { id: 'events', label: 'Events', title: 'Events', Icon: Bell },
    { id: 'log', label: 'General log', title: 'General log', Icon: List },
  ] },
  { label: 'System', items: [
    { id: 'setup', label: 'Server Setup', title: 'Server Setup', Icon: Server },
    { id: 'power', label: 'Raspberry Pi', title: 'Raspberry Pi', Icon: Power },
    { id: 'update', label: 'Software update', title: 'Software update', Icon: CloudDownload },
    { id: 'about', label: 'About', title: 'About', Icon: Info },
  ] },
] as const;
type SettingsPage = (typeof groups)[number]['items'][number]['id'];
const topics = groups.flatMap(({ items }) => [...items]);
const sonosLayouts = [
  { value: undefined, label: 'Automatic' },
  { value: 'compact', label: 'Compact' },
  { value: 'vinyl', label: 'Vinyl' },
] as const;

export function SystemSettings({ wallpaperSource, agenda, admin, phoneAddresses, open, dialogRef, onClose, preferences, onTodaySettingsChange, layoutLocked, layoutStatus, savingSettings, homeSnapshot, homeSettings, onHomeSettingsChange, tray, sonosSettings, onSonosSettingsChange }: {
  agenda: ClockAgenda;
  admin: AdminControls;
  wallpaperSource?: WallpaperSource;
  phoneAddresses?: string[];
  open: boolean;
  homeSnapshot?: HomeSnapshot;
  homeSettings?: HomeSettings;
  onHomeSettingsChange: (settings: HomeSettings) => void;
  sonosSettings?: SonosSettings;
  onSonosSettingsChange: (settings: SonosSettings) => void;
  tray: AppTray;
  dialogRef: Ref<HTMLDialogElement>;
  onClose: () => void;
  preferences: RegionalPreferences;
  onTodaySettingsChange: (settings: TodaySettings) => void;
  layoutLocked: boolean;
  layoutStatus?: ReactNode;
  savingSettings?: boolean;
}) {
  const [page, setPage] = useState<SettingsPage>('appearance');
  const update = useSoftwareUpdate(open, admin);
  const updating = update.busy;
  const system = useWallSystem(open && (page === 'setup' || page === 'about'));
  const idPrefix = useId();
  const { calendar, settings: todaySettings } = agenda;
  const calendars = calendar.data.status === 'demo' ? undefined : calendar.calendars;

  function moveTab(event: KeyboardEvent<HTMLDivElement>) {
    const index = topics.findIndex(({ id }) => id === page);
    let next: number;
    switch (event.key) {
      case 'ArrowDown': next = (index + 1) % topics.length; break;
      case 'ArrowUp': next = (index + topics.length - 1) % topics.length; break;
      case 'Home': next = 0; break;
      case 'End': next = topics.length - 1; break;
      default: return;
    }
    event.preventDefault();
    const id = topics[next].id;
    setPage(id);
    document.getElementById(`${idPrefix}-tab-${id}`)?.focus();
  }

  return (
    <DialogPanel ref={dialogRef} className="system-settings" aria-labelledby="system-settings-title"
      onClose={(event) => {
        if (event.target !== event.currentTarget) return;
        setPage('appearance');
        onClose();
      }}>
      <header className="system-settings-header">
        <Settings className="system-settings-cog" size={24} aria-hidden="true" />
        <h2 id="system-settings-title">System Settings</h2>
        <HelpGuide tour />
        <form method="dialog"><DialogCloseButton /></form>
      </header>
      <div className="system-settings-layout">
        <div className="system-settings-picker">
          <Select aria-label="Settings topic" value={page} onChange={(event) => setPage(event.target.value as SettingsPage)}>
            {groups.map(({ label, items }) => (
              <optgroup key={label} label={label}>
                {items.map(({ id, label }) => <option key={id} value={id}>{label}{id === 'update' && update.available ? ' (New)' : ''}</option>)}
              </optgroup>
            ))}
          </Select>
        </div>
        <div className="system-settings-rail">
          <div role="tablist" aria-label="Settings topics" aria-orientation="vertical" onKeyDown={moveTab}>
            {groups.map(({ label, items }) => (
              <div className="system-settings-group" key={label} role="group" aria-label={label}>
                <span className="system-settings-group-label" aria-hidden="true">{label}</span>
                {items.map(({ id, label: itemLabel, Icon }) => (
                  <Button key={id} id={`${idPrefix}-tab-${id}`} variant="quiet" role="tab"
                    aria-selected={page === id} aria-controls={`${idPrefix}-panel-${id}`}
                    tabIndex={page === id ? 0 : -1} onClick={() => setPage(id)}>
                    <Icon size={19} aria-hidden="true" /> <span title={itemLabel}>{itemLabel}</span>
                    {id === 'update' && update.available && <UpdateBadge />}
                  </Button>
                ))}
              </div>
            ))}
          </div>
        </div>
        {topics.map(({ id, title }) => (
          <section key={id} className="system-settings-detail" id={`${idPrefix}-panel-${id}`} role="tabpanel"
            aria-labelledby={`${idPrefix}-tab-${id}`} hidden={page !== id} tabIndex={page === id ? 0 : -1}>
            {page === id && <>
              <h3>{title}</h3>
              {open && page === 'notifications' && <div className="system-settings-rows">
                <SystemPreferences admin={admin} section="notifications" />
              </div>}
              {open && page === 'screen-saver' && <div className="system-settings-rows">
                <ScreenSaverSettings agenda={agenda} admin={admin} />
              </div>}
              {open && page === 'setup' && <ServerSetup admin={admin} system={system} />}
              {page === 'about' && <AboutDaylight installedVersion={system?.version} />}
              {open && page === 'orientation' && <div className="system-settings-rows">
                <OrientationControl admin={admin} />
              </div>}
              {open && page === 'audio' && <WallAudioControl admin={admin} />}
              {open && page === 'browser' && <div className="admin-settings">
                <KioskControl admin={admin} />
                <Button onClick={() => window.location.reload()}>Reload browser</Button>
              </div>}
              {open && page === 'wifi' && <GuestWifiSettings admin={admin} />}
              {page === 'lock' && <div className="admin-settings"><AppLock admin={admin} /></div>}
              {page === 'phone' && <div className="admin-settings">
                <PhoneConsoleAccess addresses={phoneAddresses} />
              </div>}
              {open && page === 'power' && <div className="admin-settings">
                <p>Reboot or shut down the Pi that runs Daylight and the phone console.</p>
                {updating && <p role="status">Power controls are unavailable during an update.</p>}
                <ShutdownControl admin={admin} disabled={updating} />
              </div>}
              {page === 'video' && <div className="system-settings-video">
                <CastSettings admin={admin} />
                <PhoneConsoleAccess addresses={phoneAddresses} view="video" />
              </div>}
              {(page === 'events' || page === 'log') && <ActivityList mode={page} preferences={preferences} authorize={admin.authorize} />}
              {page === 'agenda' && (
                <fieldset className="system-module-fields" aria-label="Calendar options" disabled={layoutLocked}>
                  {calendar.data.status === 'loading' && !calendars?.length ? <Skeleton label="Loading calendars" />
                    : <TodaySettingsFields calendars={calendars} value={todaySettings} onChange={onTodaySettingsChange} />}
                </fieldset>
              )}
              {page === 'home' && (
                <fieldset className="system-module-fields" aria-label="Dashboard device selection" disabled={layoutLocked}>
                  <HomeSettingsFields snapshot={homeSnapshot} value={homeSettings} onChange={onHomeSettingsChange} />
                </fieldset>
              )}
              {page === 'sonos' && (
                <fieldset className="system-module-fields system-settings-rows" disabled={layoutLocked}>
                  <SettingChoices label="Dashboard layout" value={sonosSettings?.layout} options={sonosLayouts}
                    onChange={(layout) => onSonosSettingsChange({ ...sonosSettings, layout })} />
                  <SettingChoices label="Album sleeves in the Sonos app" value={sonosSettings?.showSleeves === false ? 'hide' : 'show'}
                    options={[{ value: 'show', label: 'Show' }, { value: 'hide', label: 'Hide' }]}
                    onChange={(value) => onSonosSettingsChange({ ...sonosSettings, showSleeves: value === 'show' })} />
                </fieldset>
              )}
              {page === 'appearance' && <div className="system-settings-rows">
                {open && (onWall ? <SystemPreferences wallpaperSource={wallpaperSource} admin={admin} section="appearance" /> : <p>Change appearance directly on the wall.</p>)}
              </div>}
              {page === 'tray' && <AppTraySettings tray={tray} />}
            </>}
            {id === 'update' && open && page === 'update' && (
              <div className="admin-settings update-settings">
                <ReleaseControls admin={admin} update={update} />
              </div>
            )}
          </section>
        ))}
      </div>
      <span className="system-settings-save-announcement" role="status">{savingSettings ? 'Saving settings…' : ''}</span>
      {layoutStatus && <footer className="system-settings-footer">{layoutStatus}</footer>}
    </DialogPanel>
  );
}
