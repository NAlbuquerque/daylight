import { useEffect, useState, type FormEvent } from 'react';
import { isRegionalPreferences, type RegionalPreferences } from '../domain/dashboard';
import { Button, Select } from '../ui/Controls';
import type { AdminControls } from './useAdminAccess';

type RegionalSnapshot = { revision: number; preferences: RegionalPreferences };
const timeZones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
];

export function RegionalSettings({ admin }: { admin: AdminControls }) {
  const [saved, setSaved] = useState<RegionalSnapshot>();
  const [draft, setDraft] = useState<RegionalPreferences>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const unlocked = admin.unlocked;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/preferences', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw new Error('Regional settings are unavailable.');
        const next = await response.json() as RegionalSnapshot;
        if (!Number.isSafeInteger(next.revision) || !isRegionalPreferences(next.preferences)) throw new Error('Regional settings are unavailable.');
        if (controller.signal.aborted) return;
        setSaved(next);
        setDraft(next.preferences);
        setStatus('');
      } catch {
        if (!controller.signal.aborted) setStatus('Regional settings are unavailable.');
      }
    }
    void load();
    return () => controller.abort();
  }, [unlocked]);

  async function save(revision: number, preferences: RegionalPreferences) {
    setBusy(true);
    setStatus('');
    try {
      const response = await fetch('/api/preferences', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, preferences }), signal: AbortSignal.timeout(5000),
      });
      if (response.status === 401) { admin.authorize(() => void save(revision, preferences), true); return; }
      const result = await response.json();
      if (response.status === 409 && result.latest) {
        setSaved(result.latest);
        setDraft(result.latest.preferences);
        setStatus(result.error);
        return;
      }
      if (!response.ok) throw new Error(result.error || 'Could not save regional settings.');
      setSaved(result);
      setDraft(result.preferences);
      setStatus('Regional settings saved.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save regional settings.');
    } finally {
      setBusy(false);
    }
  }

  function change(changes: Partial<RegionalPreferences>) {
    setDraft((current) => current && { ...current, ...changes });
    setStatus('');
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saved && draft && !busy) admin.authorize(() => void save(saved.revision, draft));
  }

  if (!saved || !draft) return <p role="status">{status || 'Loading regional settings…'}</p>;
  const changed = draft.temperatureUnit !== saved.preferences.temperatureUnit || draft.timeFormat !== saved.preferences.timeFormat
    || draft.timeZone !== saved.preferences.timeZone;
  return <form onSubmit={apply}>
    <fieldset className="phone-console-fields" disabled={busy}>
      <label>Temperature unit
        <Select value={draft.temperatureUnit} onChange={(event) => change({ temperatureUnit: event.currentTarget.value === 'C' ? 'C' : 'F' })}>
          <option value="F">Fahrenheit</option>
          <option value="C">Celsius</option>
        </Select>
      </label>
      <label>Time format
        <Select value={draft.timeFormat} onChange={(event) => change({ timeFormat: event.currentTarget.value === '24h' ? '24h' : '12h' })}>
          <option value="12h">12-hour</option>
          <option value="24h">24-hour</option>
        </Select>
      </label>
      <label>Time zone
        <Select value={draft.timeZone} onChange={(event) => change({ timeZone: event.currentTarget.value })}>
          {!timeZones.includes(draft.timeZone) && <option value={draft.timeZone}>{draft.timeZone}</option>}
          {timeZones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
        </Select>
      </label>
      <Button type="submit" variant="primary" disabled={!changed}>{busy ? 'Saving…' : 'Save regional settings'}</Button>
    </fieldset>
    {status && <p role="status">{status}</p>}
  </form>;
}
