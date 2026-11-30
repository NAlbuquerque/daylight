import { ArrowLeft, Bell, CalendarDays, CircleHelp, ChevronRight, List } from 'lucide-react';
import { useRef, useState, type Ref } from 'react';
import { moduleCatalog } from '../domain/moduleCatalog';
import type { RegionalPreferences } from '../domain/dashboard';
import type { CalendarInfo } from '../modules/today/events';
import type { TodaySettings } from '../modules/today/settings';
import { TodaySettingsFields } from '../modules/today/TodaySettingsFields';
import { HelpGuide } from '../help/HelpGuide';
import { TextSizeControl } from '../ui/TextSizeControl';
import { AppearanceControl } from '../ui/AppearanceControl';
import { Button, DialogCloseButton } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import { ActivityList } from './ActivityList';

const groups = [
  { label: 'Modules', items: [
    { id: 'agenda', label: moduleCatalog.agenda.label, title: 'Calendar settings', Icon: CalendarDays },
  ] },
  { label: 'Activity', items: [
    { id: 'events', label: 'Events', title: 'Events', Icon: Bell },
    { id: 'log', label: 'General log', title: 'General log', Icon: List },
  ] },
  { label: 'Support', items: [
    { id: 'help', label: 'Help', title: 'Features at a glance', Icon: CircleHelp },
  ] },
] as const;
type SettingsPage = (typeof groups)[number]['items'][number]['id'];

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
          <Button ref={back} variant="quiet" aria-label="Back to system settings" onClick={() => {
            setPage(null);
            requestAnimationFrame(() => menu.current?.querySelector<HTMLButtonElement>(`[data-page="${page}"]`)?.focus());
          }}>
            <ArrowLeft size={20} aria-hidden="true" />
          </Button>
        ) : null}
        <h2 id="system-settings-title">{groups.flatMap(({ items }) => [...items]).find(({ id }) => id === page)?.title ?? 'System Settings'}</h2>
        <form method="dialog"><DialogCloseButton /></form>
      </header>
      {page === 'help' ? <HelpGuide /> : null}
      {page === 'events' || page === 'log' ? <ActivityList mode={page} preferences={preferences} /> : null}
      {page === 'agenda' ? (
        <fieldset className="system-module-fields" aria-label="Calendar options" disabled={layoutLocked}>
          <TodaySettingsFields calendars={calendars} value={todaySettings} onChange={onTodaySettingsChange} />
        </fieldset>
      ) : null}
      {!page ? (
        <div className="system-settings-rows" ref={menu}>
          <AppearanceControl />
          <TextSizeControl />
          {groups.map(({ label, items }) => (
            <section className="system-settings-group" key={label} aria-label={label}>
              <h3>{label}</h3>
              <div className="system-settings-group-items">
                {items.map(({ id, label: itemLabel, Icon }) => (
                  <Button key={id} data-page={id} variant="quiet" onClick={() => openPage(id)}>
                    <Icon size={20} aria-hidden="true" /> {itemLabel} <ChevronRight size={18} aria-hidden="true" />
                  </Button>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : null}
    </DialogPanel>
  );
}
