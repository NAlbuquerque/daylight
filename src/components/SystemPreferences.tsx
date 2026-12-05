import { useEffect, useState, type FormEvent } from 'react';
import { isRegionalPreferences, type RegionalPreferences } from '../domain/dashboard';
import { appearances, isWallAppearance, textSizes, type WallAppearance } from '../domain/wallAppearance';
import { Button, Select } from '../ui/Controls';
import type { AdminControls } from './useAdminAccess';
import './system-preferences.css';

type Preferences = { preferences: RegionalPreferences; wallAppearance?: WallAppearance };
type PreferencesSnapshot = Preferences & { revision: number };
const timeZones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
];
const themeLabels = { system: 'System', light: 'Light', dark: 'Dark' } as const;
const sizeLabels = { standard: 'Standard', large: 'Large', 'extra-large': 'Extra large' } as const;

function readSnapshot(next: Partial<PreferencesSnapshot>): PreferencesSnapshot {
  if (typeof next.revision !== 'number' || !Number.isSafeInteger(next.revision) || !isRegionalPreferences(next.preferences)
    || (next.wallAppearance !== undefined && !isWallAppearance(next.wallAppearance))) {
    throw new Error('System preferences are unavailable.');
  }
  return { revision: next.revision, preferences: next.preferences, wallAppearance: next.wallAppearance };
}

export function SystemPreferences({ admin, displayOnly = false }: { admin: AdminControls; displayOnly?: boolean }) {
  const [saved, setSaved] = useState<PreferencesSnapshot>();
  const [draft, setDraft] = useState<Preferences>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/preferences', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw new Error('System preferences are unavailable.');
        const next = readSnapshot(await response.json());
        if (controller.signal.aborted) return;
        setSaved(next);
        setDraft(next);
      } catch {
        if (!controller.signal.aborted) setStatus('System preferences are unavailable.');
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  async function save(revision: number, changes: Partial<Preferences>) {
    setBusy(true);
    setStatus('');
    try {
      const response = await fetch('/api/preferences', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, ...changes }), signal: AbortSignal.timeout(5000),
      });
      if (response.status === 401) { admin.authorize(() => void save(revision, changes), true); return; }
      const result = await response.json();
      if (response.status === 409 || response.ok) {
        const next = readSnapshot(response.ok ? result : result.latest);
        setSaved(next);
        setDraft(next);
        setStatus(response.ok ? 'Settings saved to the Pi.' : result.error);
        return;
      }
      throw new Error(result.error || 'Could not save system preferences.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save system preferences.');
    } finally {
      setBusy(false);
    }
  }

  if (!saved || !draft) return <p role="status">{status || 'Loading system preferences…'}</p>;
  const { preferences, wallAppearance } = draft;
  const regionalChanged = preferences.temperatureUnit !== saved.preferences.temperatureUnit
    || preferences.timeFormat !== saved.preferences.timeFormat || preferences.timeZone !== saved.preferences.timeZone;
  const appearanceChanged = wallAppearance?.theme !== saved.wallAppearance?.theme
    || wallAppearance?.textSize !== saved.wallAppearance?.textSize;
  const dirty = appearanceChanged || (!displayOnly && regionalChanged);

  function changeRegional(changes: Partial<RegionalPreferences>) {
    setDraft((current) => current && { ...current, preferences: { ...current.preferences, ...changes } });
    setStatus('');
  }

  function changeAppearance(changes: Partial<WallAppearance>) {
    setDraft((current) => current && { ...current, wallAppearance: { ...current.wallAppearance, ...changes } });
    setStatus('');
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!saved || !dirty || busy) return;
    const changes = {
      preferences: !displayOnly && regionalChanged ? preferences : undefined,
      wallAppearance: appearanceChanged ? wallAppearance ?? {} : undefined,
    };
    admin.authorize(() => void save(saved.revision, changes));
  }

  return <form className="system-preferences" onSubmit={apply}>
    <fieldset className="system-preferences-fields" disabled={busy}>
      {!displayOnly && <legend>Wall appearance</legend>}
      <label>Wall theme
        <Select value={wallAppearance?.theme ?? ''} onChange={(event) => {
          const value = event.currentTarget.value;
          changeAppearance({ theme: appearances.find((option) => option === value) });
        }}>
          <option value="">Use the wall browser’s setting</option>
          {appearances.map((option) => <option key={option} value={option}>{themeLabels[option]}</option>)}
        </Select>
      </label>
      <label>Wall text size
        <Select value={wallAppearance?.textSize ?? ''} onChange={(event) => {
          const value = event.currentTarget.value;
          changeAppearance({ textSize: textSizes.find((option) => option === value) });
        }}>
          <option value="">Use the wall browser’s setting</option>
          {textSizes.map((option) => <option key={option} value={option}>{sizeLabels[option]}</option>)}
        </Select>
      </label>
    </fieldset>
    {!displayOnly && <fieldset className="system-preferences-fields" disabled={busy}>
      <legend>Regional settings</legend>
      <label>Temperature unit
        <Select value={preferences.temperatureUnit} onChange={(event) => changeRegional({ temperatureUnit: event.currentTarget.value === 'C' ? 'C' : 'F' })}>
          <option value="F">Fahrenheit</option>
          <option value="C">Celsius</option>
        </Select>
      </label>
      <label>Time format
        <Select value={preferences.timeFormat} onChange={(event) => changeRegional({ timeFormat: event.currentTarget.value === '24h' ? '24h' : '12h' })}>
          <option value="12h">12-hour</option>
          <option value="24h">24-hour</option>
        </Select>
      </label>
      <label>Time zone
        <Select value={preferences.timeZone} onChange={(event) => changeRegional({ timeZone: event.currentTarget.value })}>
          {!timeZones.includes(preferences.timeZone) && <option value={preferences.timeZone}>{preferences.timeZone}</option>}
          {timeZones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
        </Select>
      </label>
    </fieldset>}
    <Button type="submit" variant="primary" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save settings'}</Button>
    {status && <p role="status">{status}</p>}
  </form>;
}
