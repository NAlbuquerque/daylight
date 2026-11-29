import type { Ref } from 'react';
import { Button } from '../../ui/Controls';
import { DialogPanel } from '../../ui/Panel';
import { TodaySettingsFields } from './TodaySettingsFields';
import type { CalendarInfo } from './events';
import type { TodaySettings } from './settings';

export function TodaySettingsDialog({ dialogRef, value, onChange, calendars }: {
  dialogRef: Ref<HTMLDialogElement>;
  value: TodaySettings;
  calendars?: readonly CalendarInfo[];
  onChange: (settings: TodaySettings) => void;
}) {
  return (
    <DialogPanel ref={dialogRef} className="today-settings-dialog" aria-labelledby="today-settings-title">
      <header className="today-settings-header">
        <h2 id="today-settings-title">Today settings</h2>
        <form method="dialog"><Button type="submit">Done</Button></form>
      </header>
      <TodaySettingsFields calendars={calendars} value={value} onChange={onChange} />
    </DialogPanel>
  );
}
