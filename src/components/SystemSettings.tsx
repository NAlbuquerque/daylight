import { AdminSettings } from './AdminSettings';
import type { AdminControls } from './useAdminAccess';
import { Bell, CalendarDays, CircleHelp, House, List, Monitor, Music2, Server, Settings, Shield } from 'lucide-react';
import { useId, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { moduleCatalog } from '../domain/moduleCatalog';
import type { RegionalPreferences } from '../domain/dashboard';
import type { CalendarInfo } from '../modules/today/events';
import type { TodaySettings } from '../modules/today/settings';
import { TodaySettingsFields } from '../modules/today/TodaySettingsFields';
import { HelpGuide } from '../help/HelpGuide';
import { TextSizeControl } from '../ui/TextSizeControl';
import { AppearanceControl } from '../ui/AppearanceControl';
import { Button, DialogCloseButton, Select } from '../ui/Controls';
import { HomeSettingsFields } from '../modules/home/HomeSettingsFields';
import type { HomeSettings } from '../modules/home/settings';
import type { HomeSnapshot } from '../modules/home/types';
import type { SonosLayout } from '../modules/sonos/types';
import { DialogPanel } from '../ui/Panel';
import { ActivityList } from './ActivityList';
import { ServerSetup } from './ServerSetup';

const groups = [
  { label: 'This device', items: [
    { id: 'appearance', label: 'Appearance', title: 'Appearance', Icon: Monitor },
  ] },
  { label: 'Modules', items: [
    { id: 'agenda', label: moduleCatalog.agenda.label, title: 'Calendar settings', Icon: CalendarDays },
    { id: 'home', label: 'Indoor climate & lights', title: 'Indoor climate & lights settings', Icon: House },
    { id: 'sonos', label: 'Sonos', title: 'Sonos settings', Icon: Music2 },
  ] },
  { label: 'Activity', items: [
    { id: 'events', label: 'Events', title: 'Events', Icon: Bell },
    { id: 'log', label: 'General log', title: 'General log', Icon: List },
  ] },
  { label: 'Support', items: [
    { id: 'setup', label: 'Server Setup', title: 'Server Setup', Icon: Server },
    { id: 'admin', label: 'Administration', title: 'Administration', Icon: Shield },
    { id: 'help', label: 'Help', title: 'Features at a glance', Icon: CircleHelp },
  ] },
] as const;
type SettingsPage = (typeof groups)[number]['items'][number]['id'];
const topics = groups.flatMap(({ items }) => [...items]);

export function SystemSettings({ admin, dialogRef, onClose, preferences, calendars, todaySettings, onTodaySettingsChange, layoutLocked, layoutStatus, savingSettings, homeSnapshot, homeSettings, onHomeSettingsChange, trayEdge, onTrayEdgeChange, sonosLayout, onSonosLayoutChange }: {
  admin: AdminControls;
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
  calendars?: readonly CalendarInfo[];
  todaySettings: TodaySettings;
  onTodaySettingsChange: (settings: TodaySettings) => void;
  layoutLocked: boolean;
  layoutStatus?: ReactNode;
  savingSettings?: boolean;
}) {
  const [page, setPage] = useState<SettingsPage>('appearance');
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
      onClose={() => { setPage('appearance'); onClose(); }}>
      <header className="system-settings-header">
        <Settings className="system-settings-cog" size={24} aria-hidden="true" />
        <h2 id="system-settings-title">System Settings</h2>
        <form method="dialog"><DialogCloseButton /></form>
      </header>
      <div className="system-settings-layout">
        <div className="system-settings-rail" role="tablist" aria-label="Settings topics" aria-orientation="vertical" onKeyDown={moveTab}>
          {groups.map(({ label, items }) => (
            <div className="system-settings-group" key={label} role="group" aria-label={label}>
              <span className="system-settings-group-label" aria-hidden="true">{label}</span>
              {items.map(({ id, label: itemLabel, Icon }) => (
                <Button key={id} id={`${idPrefix}-tab-${id}`} variant="quiet" role="tab"
                  aria-selected={page === id} aria-controls={`${idPrefix}-panel-${id}`}
                  tabIndex={page === id ? 0 : -1} onClick={() => setPage(id)}>
                  <Icon size={19} aria-hidden="true" /> <span>{itemLabel}</span>
                </Button>
              ))}
            </div>
          ))}
        </div>
        {topics.map(({ id, title }) => (
          <section key={id} className="system-settings-detail" id={`${idPrefix}-panel-${id}`} role="tabpanel"
            aria-labelledby={`${idPrefix}-tab-${id}`} hidden={page !== id} tabIndex={page === id ? 0 : -1}>
            {page === id && <>
              <h3>{title}</h3>
              {page === 'help' && <HelpGuide />}
              {page === 'setup' && <ServerSetup />}
              {page === 'admin' && <AdminSettings admin={admin} />}
              {(page === 'events' || page === 'log') && <ActivityList mode={page} preferences={preferences} authorize={admin.authorize} />}
              {page === 'agenda' && (
                <fieldset className="system-module-fields" aria-label="Calendar options" disabled={layoutLocked}>
                  <TodaySettingsFields calendars={calendars} value={todaySettings} onChange={onTodaySettingsChange} />
                </fieldset>
              )}
              {page === 'home' && (
                <fieldset className="system-module-fields" aria-label="Dashboard device selection" disabled={layoutLocked}>
                  <HomeSettingsFields snapshot={homeSnapshot} value={homeSettings} onChange={onHomeSettingsChange} />
                </fieldset>
              )}
              {page === 'sonos' && (
                <fieldset className="system-module-fields" disabled={layoutLocked}>
                  <label className="appearance-control">Dashboard layout
                    <Select value={sonosLayout ?? ''} onChange={(event) => {
                      const { value } = event.currentTarget;
                      onSonosLayoutChange(value === 'compact' || value === 'vinyl' ? value : undefined);
                    }}>
                      <option value="">Automatic</option>
                      <option value="compact">Compact</option>
                      <option value="vinyl">Vinyl</option>
                    </Select>
                  </label>
                  <p className="system-settings-note">Compact keeps the player on the dashboard with a Favorites shortcut. Automatic and Vinyl show Favorites when Sonos is idle.</p>
                </fieldset>
              )}
              {page === 'appearance' && <div className="system-settings-rows">
                <AppearanceControl />
                <TextSizeControl />
                {trayEdge && <div className="appearance-control">
                  <span>App Tray position</span>
                  <div className="appearance-options system-settings-tray-options" role="group" aria-label="App Tray position">
                    <Button aria-pressed={trayEdge === 'top'} onClick={() => onTrayEdgeChange('top')}>Top</Button>
                    <Button aria-pressed={trayEdge === 'bottom'} onClick={() => onTrayEdgeChange('bottom')}>Bottom</Button>
                  </div>
                </div>}
              </div>}
            </>}
          </section>
        ))}
      </div>
      <span className="system-settings-save-announcement" role="status">{savingSettings ? 'Saving settings…' : ''}</span>
      {layoutStatus && <footer className="system-settings-footer">{layoutStatus}</footer>}
    </DialogPanel>
  );
}
