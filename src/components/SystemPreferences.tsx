import { useEffect, useState, type FormEvent } from 'react';
import { isRegionalPreferences, type RegionalPreferences } from '../domain/dashboard';
import { appTransitions, defaultAppTransition, isWallAppearance, textSizes, type WallAppearance } from '../domain/wallAppearance';
import { WallThemeChoices } from '../ui/AppearanceControl';
import { Button, Select } from '../ui/Controls';
import { SettingChoices } from '../ui/SettingChoices';
import { readTextSize } from '../ui/textSize';
import type { AdminControls } from './useAdminAccess';
import './system-preferences.css';

type Preferences = { preferences: RegionalPreferences; wallAppearance?: WallAppearance };
type PreferencesSnapshot = Preferences & { revision: number };
const timeZones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
];
const sizeLabels = { standard: 'Small', large: 'Medium', 'extra-large': 'Large' } as const;
const textSizeOptions = textSizes.map((value, index) => ({
  value, label: sizeLabels[value], icon: <span style={{ fontSize: 15 + index * 4 }}>Aa</span>,
}));
const transitionLabels = { 'scale-fade': 'Scale and Fade', fade: 'Fade', instant: 'Instant' } as const;
const transitionOptions = appTransitions.map((value) => ({ value, label: transitionLabels[value] }));
const temperatureOptions = [{ value: 'F', label: '°F' }, { value: 'C', label: '°C' }] as const;
const timeFormatOptions = [{ value: '12h', label: '12 hr' }, { value: '24h', label: '24 hr' }] as const;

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
    || wallAppearance?.textSize !== saved.wallAppearance?.textSize
    || wallAppearance?.appTransition !== saved.wallAppearance?.appTransition;
  const dirty = displayOnly ? appearanceChanged : regionalChanged;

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
      wallAppearance: displayOnly && appearanceChanged ? wallAppearance ?? {} : undefined,
    };
    admin.authorize(() => void save(saved.revision, changes));
  }

  return <form className="system-preferences" onSubmit={apply}>
    {displayOnly && <fieldset className="system-preferences-fields" disabled={busy}>
      <WallThemeChoices value={wallAppearance?.theme} onChange={(theme) => changeAppearance({ theme })} />
      <SettingChoices label="Wall text size" value={wallAppearance?.textSize ?? readTextSize()}
        options={textSizeOptions} onChange={(textSize) => changeAppearance({ textSize })} />
      <SettingChoices label="App transition" value={wallAppearance?.appTransition ?? defaultAppTransition}
        options={transitionOptions} onChange={(appTransition) => changeAppearance({ appTransition })} />
    </fieldset>}
    {!displayOnly && <fieldset className="system-preferences-fields" disabled={busy}>
      <SettingChoices label="Temperature unit" value={preferences.temperatureUnit}
        options={temperatureOptions} onChange={(temperatureUnit) => changeRegional({ temperatureUnit })} />
      <SettingChoices label="Time format" value={preferences.timeFormat}
        options={timeFormatOptions} onChange={(timeFormat) => changeRegional({ timeFormat })} />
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
