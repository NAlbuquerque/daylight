import { Skeleton } from '../ui/Skeleton';
import { useEffect, useRef, useState } from 'react';
import type { CalendarOption, CalendarSettingsSnapshot, CountdownCalendarMode, PersistentAlertMode } from '../modules/today/settings';
import { Button, Input, Select } from '../ui/Controls';
import type { AdminControls } from './useAdminAccess';

function selections(options: CalendarOption[]) {
  return options.filter((option) => option.connected).map(({ id, showInCalendar, meals, school, persistentAlerts, countdown }) => ({
    id, showInCalendar, meals, school, persistentAlerts, countdown,
  }));
}

export function CalendarSettings({ admin }: { admin: AdminControls }) {
  const [saved, setSaved] = useState<CalendarSettingsSnapshot>();
  const [draft, setDraft] = useState<CalendarOption[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const dirty = saved && JSON.stringify(selections(saved.calendars)) !== JSON.stringify(selections(draft));

  async function sync(apply: boolean) {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setStatus(apply ? 'Saving calendars…' : 'Finding iCloud calendars…');
    try {
      const response = await fetch('/api/calendar-settings', {
        method: apply ? 'PUT' : 'GET',
        headers: apply ? { 'Content-Type': 'application/json' } : undefined,
        body: apply ? JSON.stringify({ revision: saved?.revision, calendars: selections(draft) }) : undefined,
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
      });
      if (response.status === 401) { admin.authorize(() => {}, true); return; }
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok && !result.latest) {
        setStatus(result.error || 'Could not update calendars. Try again.');
        return;
      }
      const next: CalendarSettingsSnapshot = response.ok ? result : result.latest;
      setSaved(next);
      setDraft(next.calendars);
      setStatus(!response.ok ? result.error : apply ? 'Calendar settings saved.' : '');
    } catch {
      if (!controller.signal.aborted) setStatus('Could not reach Daylight. Try again.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function change(id: string, changes: Partial<CalendarOption>) {
    setDraft(draft.map((item) => item.id === id ? { ...item, ...changes }
      : changes.school ? { ...item, school: false } : item));
    setStatus('');
  }

  return <div className="calendar-manager">
    <header>
      <strong>iCloud Calendar</strong>
      <Button disabled={busy || dirty} onClick={() => void sync(false)}>Find calendars</Button>
    </header>
    {saved && !saved.configured && <p>Configure the iCloud account on the Pi first.</p>}
    {saved?.configured && <>
      {!saved.available && <p>iCloud is unavailable. Showing saved calendars only.</p>}
      {saved.available && !draft.length && <p>No calendars found. Check that each calendar has a unique name.</p>}
      {!!draft.length && <p>Connect calendars to Daylight, then choose where their events appear.</p>}
      {draft.map(({ id, label, connected, showInCalendar, meals, school, persistentAlerts, countdown }) =>
        <fieldset key={id} disabled={busy} aria-label={label}>
          <label><Input type="checkbox" checked={connected} aria-label={`Connect ${label}`}
            onChange={(event) => change(id, { connected: event.currentTarget.checked })} />
            <strong>{label}</strong></label>
          {connected && <div>
            <label><Input type="checkbox" checked={showInCalendar}
              onChange={(event) => change(id, { showInCalendar: event.currentTarget.checked })} />
              Show in Calendar</label>
            <label><Input type="checkbox" checked={!!meals}
              onChange={(event) => change(id, { meals: event.currentTarget.checked })} />
              Use in Meals</label>
            <label><Input type="checkbox" checked={!!school}
              onChange={(event) => change(id, { school: event.currentTarget.checked })} />
              Use for school schedule</label>
            <label>Countdown
              <Select value={countdown} onChange={(event) => change(id, { countdown: event.currentTarget.value as CountdownCalendarMode })}>
                <option value="off">Off</option>
                <option value="marked">Marked &amp; special dates</option>
                <option value="all">All events</option>
              </Select>
            </label>
            {showInCalendar && <label>Keep alerts until dismissed
              <Select value={persistentAlerts ?? 'off'} onChange={(event) =>
                change(id, { persistentAlerts: event.currentTarget.value as PersistentAlertMode })}>
                <option value="off">Off</option>
                <option value="marked">Marked #sticky</option>
                <option value="all">All alerts</option>
              </Select>
            </label>}
          </div>}
        </fieldset>)}
      {draft.some((item) => item.connected && item.showInCalendar && item.persistentAlerts === 'marked') &&
        <p>Set an alert in Apple Calendar and put #sticky on its own line in Notes. People sharing the event can see this tag.</p>}
      {draft.some((item) => item.connected && item.countdown === 'marked') &&
        <p>Special dates include birthdays and recognized holidays. Add [Countdown] to either end of other event titles.</p>}
      {!!draft.length && <div className="phone-console-actions">
        <Button disabled={busy || !dirty} onClick={() => { setDraft(saved.calendars); setStatus(''); }}>Discard</Button>
        <Button variant="primary" disabled={busy || !dirty} onClick={() => void sync(true)}>Apply</Button>
      </div>}
    </>}
    {busy && !saved ? <Skeleton label="Finding iCloud calendars" /> : status && <p role="status">{status}</p>}
  </div>;
}
