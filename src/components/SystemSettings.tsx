import { CastSettings } from './CastSettings';
import { version } from '../../package.json';
import { Skeleton } from '../ui/Skeleton';
import { PhoneConsoleAccess } from './PhoneConsoleAccess';
import { AdminSettings, ReleaseControls } from './AdminSettings';
import type { AdminControls } from './useAdminAccess';
import { Bell, CalendarDays, House, Info, List, Monitor, Moon, Music2, PanelBottom, PanelTop, Server, Settings, Shield, Video } from 'lucide-react';
import { useId, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { moduleCatalog } from '../domain/moduleCatalog';
import type { RegionalPreferences } from '../domain/dashboard';
import type { CalendarInfo } from '../modules/today/events';
import type { TodaySettings } from '../modules/today/settings';
import { TodaySettingsFields } from '../modules/today/TodaySettingsFields';
import { HelpGuide } from '../help/HelpGuide';
import { Button, DialogCloseButton } from '../ui/Controls';
import { SettingChoices } from '../ui/SettingChoices';
import { HomeSettingsFields } from '../modules/home/HomeSettingsFields';
import type { HomeSettings } from '../modules/home/settings';
import type { HomeSnapshot } from '../modules/home/types';
import type { SonosLayout } from '../modules/sonos/types';
import { DialogPanel } from '../ui/Panel';
import { ActivityList } from './ActivityList';
import { ServerSetup } from './ServerSetup';
import { SystemPreferences } from './SystemPreferences';
import { ScreenSaverSettings } from './ScreenSaverSettings';

const onWall = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
const groups = [
  { label: 'This device', items: [
    { id: 'appearance', label: 'Appearance', title: 'Appearance', Icon: Monitor },
  ] },
  { label: 'Wall', items: [
    { id: 'screen-saver', label: 'Screen saver', title: 'Screen saver', Icon: Moon },
  ] },
  { label: 'Modules', items: [
    { id: 'agenda', label: moduleCatalog.agenda.label, title: 'Calendar settings', Icon: CalendarDays },
    { id: 'home', label: 'Indoor climate & lights', title: 'Indoor climate & lights settings', Icon: House },
    { id: 'sonos', label: 'Sonos', title: 'Sonos settings', Icon: Music2 },
  ] },
  { label: 'Remote control', items: [
    { id: 'video', label: 'Video', title: 'Video', Icon: Video },
  ] },
  { label: 'Activity', items: [
    { id: 'events', label: 'Events', title: 'Events', Icon: Bell },
    { id: 'log', label: 'General log', title: 'General log', Icon: List },
  ] },
  { label: 'Support', items: [
    { id: 'setup', label: 'Server Setup', title: 'Server Setup', Icon: Server },
    { id: 'admin', label: 'Administration', title: 'Administration', Icon: Shield },
    { id: 'about', label: 'About', title: 'About', Icon: Info },
  ] },
] as const;
type SettingsPage = (typeof groups)[number]['items'][number]['id'];
const topics = groups.flatMap(({ items }) => [...items]);
const trayPositions = [
  { value: 'top', label: 'Top', icon: <PanelTop size={19} /> },
  { value: 'bottom', label: 'Bottom', icon: <PanelBottom size={19} /> },
] as const;
const sonosLayouts = [
  { value: undefined, label: 'Automatic' },
  { value: 'compact', label: 'Compact' },
  { value: 'vinyl', label: 'Vinyl' },
] as const;

export function SystemSettings({ admin, phoneAddresses, open, dialogRef, onClose, preferences, calendars, todaySettings, onTodaySettingsChange, layoutLocked, layoutStatus, savingSettings, homeSnapshot, homeSettings, onHomeSettingsChange, trayEdge, onTrayEdgeChange, sonosLayout, onSonosLayoutChange }: {
  admin: AdminControls;
  phoneAddresses?: string[];
  open: boolean;
  homeSnapshot?: HomeSnapshot;
  homeSettings?: HomeSettings;
  onHomeSettingsChange: (settings: HomeSettings) => void;
  sonosLayout?: SonosLayout;
  onSonosLayoutChange: (layout?: SonosLayout) => void;
  trayEdge?: 'top' | 'bottom';
  onTrayEdgeChange: (edge: 'top' | 'bottom') => void;
  dialogRef: Ref<HTMLDialogElement>;
  onClose: () => void;
  preferences: RegionalPreferences;
  calendars?: readonly CalendarInfo[] | null;
  todaySettings: TodaySettings;
  onTodaySettingsChange: (settings: TodaySettings) => void;
  layoutLocked: boolean;
  layoutStatus?: ReactNode;
  savingSettings?: boolean;
}) {
  const [page, setPage] = useState<SettingsPage>('appearance');
  const [updating, setUpdating] = useState(false);
  const idPrefix = useId();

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
        <form method="dialog"><DialogCloseButton /></form>
      </header>
      <div className="system-settings-layout">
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
              {open && page === 'screen-saver' && <div className="system-settings-rows">
                <ScreenSaverSettings admin={admin} />
              </div>}
              {page === 'setup' && <ServerSetup />}
              {page === 'admin' && <AdminSettings admin={admin} updating={updating} phoneAddresses={phoneAddresses} />}
              {page === 'video' && <div className="system-settings-video">
                <CastSettings admin={admin} />
                <PhoneConsoleAccess addresses={phoneAddresses} view="video" />
              </div>}
              {(page === 'events' || page === 'log') && <ActivityList mode={page} preferences={preferences} authorize={admin.authorize} />}
              {page === 'agenda' && (
                <fieldset className="system-module-fields" aria-label="Calendar options" disabled={layoutLocked}>
                  {calendars === null ? <Skeleton label="Loading calendars" />
                    : <TodaySettingsFields calendars={calendars} value={todaySettings} onChange={onTodaySettingsChange} />}
                </fieldset>
              )}
              {page === 'home' && (
                <fieldset className="system-module-fields" aria-label="Dashboard device selection" disabled={layoutLocked}>
                  <HomeSettingsFields snapshot={homeSnapshot} value={homeSettings} onChange={onHomeSettingsChange} />
                </fieldset>
              )}
              {page === 'sonos' && (
                <fieldset className="system-module-fields" disabled={layoutLocked}>
                  <SettingChoices label="Dashboard layout" value={sonosLayout} options={sonosLayouts}
                    onChange={onSonosLayoutChange} />
                </fieldset>
              )}
              {page === 'appearance' && <div className="system-settings-rows">
                {open && (onWall ? <SystemPreferences admin={admin} displayOnly /> : <p>Change appearance directly on the wall.</p>)}
                {trayEdge && <SettingChoices label="App Tray position" value={trayEdge}
                  options={trayPositions} onChange={onTrayEdgeChange} />}
              </div>}
            </>}
            {/* Keep the same update check active for the Pi power controls in Administration. */}
            {id === 'about' && open && (page === 'about' || page === 'admin' || updating) && (
              <div className="admin-settings about-settings">
                <ReleaseControls admin={admin} onUpdateBusyChange={setUpdating} header={(current) => <>
                  <div className="daylight-about">
                    <img src="/assets/horizon.svg" alt="" />
                    <strong>Daylight</strong>
                    <span>Version {current?.replace(/^v/, '') || version}</span>
                    <HelpGuide />
                  </div>
                  <h4>Software update</h4>
                </>} />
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
