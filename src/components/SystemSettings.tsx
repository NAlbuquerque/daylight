import { ArrowLeft, Bell, CalendarDays, CircleHelp, ChevronRight, LayoutGrid, List } from 'lucide-react';
import { useRef, useState, type Ref } from 'react';
import type { RegionalPreferences } from '../domain/dashboard';
import type { CalendarInfo } from '../modules/today/events';
import type { TodaySettings } from '../modules/today/settings';
import { TodaySettingsFields } from '../modules/today/TodaySettingsFields';
import { HelpGuide } from '../help/HelpGuide';
import { AppearanceControl } from '../ui/AppearanceControl';
import { Button } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import { ActivityList } from './ActivityList';

const pages = [
  { id: 'modules', label: 'Modules', title: 'Modules', Icon: LayoutGrid },
  { id: 'events', label: 'Events', title: 'Events', Icon: Bell },
  { id: 'log', label: 'General log', title: 'General log', Icon: List },
  { id: 'help', label: 'Help', title: 'Features at a glance', Icon: CircleHelp },
] as const;
type SettingsPage = (typeof pages)[number]['id'] | 'agenda';

export function SystemSettings({ dialogRef, onClose, preferences, calendars, todaySettings, onTodaySettingsChange, layoutLocked }: {
  dialogRef: Ref<HTMLDialogElement>;
  onClose: () => void;
  preferences: RegionalPreferences;
  calendars?: readonly CalendarInfo[];
  todaySettings: TodaySettings;
  onTodaySettingsChange: (settings: TodaySettings) => void;
  layoutLocked: boolean;
}) {
  const [page, setPage] = useState<SettingsPage | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  function openPage(next: SettingsPage) {
    setPage(next);
    requestAnimationFrame(() => back.current?.focus());
  }

  return (
    <DialogPanel ref={dialogRef} className="system-settings" aria-labelledby="system-settings-title"
      onClose={() => { setPage(null); onClose(); }}>
      <header className="system-settings-header">
        {page ? (
          <Button ref={back} variant="quiet" aria-label={page === 'agenda' ? 'Back to modules' : 'Back to system settings'} onClick={() => {
            setPage(page === 'agenda' ? 'modules' : null);
            requestAnimationFrame(() => menu.current?.querySelector<HTMLButtonElement>(`[data-page="${page}"]`)?.focus());
          }}>
            <ArrowLeft size={20} aria-hidden="true" />
          </Button>
        ) : null}
        <h2 id="system-settings-title">{page === 'agenda' ? 'Today settings' : pages.find(({ id }) => id === page)?.title ?? 'System Settings'}</h2>
        <form method="dialog"><Button type="submit">{page === 'agenda' ? 'Done' : 'Close'}</Button></form>
      </header>
      {page === 'help' ? <HelpGuide /> : null}
      {page === 'events' || page === 'log' ? <ActivityList mode={page} preferences={preferences} /> : null}
      {page === 'agenda' ? (
        <fieldset className="system-module-fields" aria-label="Today options" disabled={layoutLocked}>
          <TodaySettingsFields calendars={calendars} value={todaySettings} onChange={onTodaySettingsChange} />
        </fieldset>
      ) : null}
      {page === 'modules' ? (
        <div className="system-settings-rows" ref={menu}>
          <Button data-page="agenda" variant="quiet" onClick={() => openPage('agenda')}>
            <CalendarDays size={20} aria-hidden="true" /> Today <ChevronRight size={18} aria-hidden="true" />
          </Button>
        </div>
      ) : null}
      {!page ? (
        <div className="system-settings-rows" ref={menu}>
          <AppearanceControl />
          {pages.map(({ id, label, Icon }) => (
            <Button key={id} data-page={id} variant="quiet" onClick={() => openPage(id)}>
              <Icon size={20} aria-hidden="true" /> {label} <ChevronRight size={18} aria-hidden="true" />
            </Button>
          ))}
        </div>
      ) : null}
    </DialogPanel>
  );
}
