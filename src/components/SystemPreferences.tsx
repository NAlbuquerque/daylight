import { isNotificationDuration, notificationDurations } from '../domain/screenSaver';
import { WallpaperSettings, type WallpaperSource } from './WallpaperSettings';
import { Skeleton } from '../ui/Skeleton';
import { useEffect, useState, type FormEvent } from 'react';
import { isRegionalPreferences, type RegionalPreferences } from '../domain/dashboard';
import { appTransitions, defaultAccent, defaultAppTransition, isWallAppearance, textSizes, type WallAppearance } from '../domain/wallAppearance';
import { AccentChoices } from '../ui/AccentChoices';
import { WallThemeChoices } from '../ui/AppearanceControl';
import { Button, Select } from '../ui/Controls';
import { SettingChoices } from '../ui/SettingChoices';
import { readTextSize } from '../ui/textSize';
import type { AdminControls } from './useAdminAccess';
import './system-preferences.css';

type Preferences = { preferences: RegionalPreferences; wallAppearance?: WallAppearance; notificationSeconds?: (typeof notificationDurations)[number] };
type PreferencesSnapshot = Preferences & { revision: number };
const timeZones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
];
const sizeLabels = { standard: 'Small', large: 'Medium', 'extra-large': 'Large', 'xx-large': 'Extra Large' } as const;
const textSizeOptions = textSizes.map((value, index) => ({
  value, label: sizeLabels[value], icon: <span style={{ fontSize: 15 + index * 4 }}>Aa</span>,
}));
const transitionLabels = { 'scale-fade': 'Scale and Fade', fade: 'Fade', instant: 'Instant' } as const;
const transitionOptions = appTransitions.map((value) => ({ value, label: transitionLabels[value] }));
const temperatureOptions = [{ value: 'F', label: '°F' }, { value: 'C', label: '°C' }] as const;
const timeFormatOptions = [{ value: '12h', label: '12 hr' }, { value: '24h', label: '24 hr' }] as const;

function readSnapshot(next: Partial<PreferencesSnapshot>): PreferencesSnapshot {
  if (typeof next.revision !== 'number' || !Number.isSafeInteger(next.revision) || !isRegionalPreferences(next.preferences)
    || (next.notificationSeconds !== undefined && !isNotificationDuration(next.notificationSeconds))
    || (next.wallAppearance !== undefined && !isWallAppearance(next.wallAppearance))) {
    throw new Error('System preferences are unavailable.');
  }
  return { revision: next.revision, preferences: next.preferences, wallAppearance: next.wallAppearance, notificationSeconds: next.notificationSeconds };
}

export function SystemPreferences({ wallpaperSource, admin, section = 'regional' }: {
  wallpaperSource?: WallpaperSource;
  admin: AdminControls; section?: 'appearance' | 'regional' | 'notifications';
}) {
  const displayOnly = section === 'appearance';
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
        setStatus(response.ok ? (displayOnly ? '' : 'Settings saved to the Pi.') : result.error);
        return;
      }
      throw new Error(result.error || 'Could not save system preferences.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save system preferences.');
    } finally {
      setBusy(false);
    }
  }

  if (!saved || !draft) return status ? <p role="status">{status}</p> : <Skeleton label="Loading system preferences" />;
  const { preferences, wallAppearance } = draft;
  const regionalChanged = preferences.temperatureUnit !== saved.preferences.temperatureUnit
    || preferences.timeFormat !== saved.preferences.timeFormat || preferences.timeZone !== saved.preferences.timeZone;

  const notificationSeconds = draft.notificationSeconds ?? 'default';
  const changed = section === 'notifications' ? notificationSeconds !== (saved.notificationSeconds ?? 'default') : regionalChanged;

  function changeRegional(changes: Partial<RegionalPreferences>) {
    setDraft((current) => current && { ...current, preferences: { ...current.preferences, ...changes } });
    setStatus('');
  }

  function changeAppearance<K extends keyof WallAppearance>(key: K, value: WallAppearance[K]) {
    if (!saved || busy || wallAppearance?.[key] === value) return;
    const next = { ...wallAppearance, [key]: value };
    admin.authorize(() => void save(saved.revision, { wallAppearance: next }));
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (displayOnly || !saved || !changed || busy) return;
    admin.authorize(() => void save(saved.revision, section === 'notifications' ? { notificationSeconds } : { preferences }));
  }

  return <form className="system-preferences" onSubmit={apply}>
    {displayOnly && <fieldset className="system-preferences-fields" disabled={busy}>
      <WallThemeChoices value={wallAppearance?.theme} onChange={(theme) => changeAppearance('theme', theme)} />
      <AccentChoices value={wallAppearance?.accent ?? defaultAccent} onChange={(accent) => changeAppearance('accent', accent)} />
      <SettingChoices label="Wall text size" value={wallAppearance?.textSize ?? readTextSize()}
        options={textSizeOptions} onChange={(textSize) => changeAppearance('textSize', textSize)} />
      {wallpaperSource && <WallpaperSettings key={JSON.stringify(wallAppearance?.wallpaper)} source={wallpaperSource}
        saved={wallAppearance?.wallpaper} onApply={value => changeAppearance('wallpaper', value)} />}
      <SettingChoices label="App date and time (experimental)" value={wallAppearance?.appClock ?? 'off'}
        options={[{ value: 'off', label: 'Off' }, { value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }] as const}
        onChange={(appClock) => changeAppearance('appClock', appClock)} />
      <SettingChoices label="App transition" value={wallAppearance?.appTransition ?? defaultAppTransition}
        options={transitionOptions} onChange={(appTransition) => changeAppearance('appTransition', appTransition)} />
    </fieldset>}
    {section === 'notifications' && <fieldset className="system-preferences-fields" disabled={busy}>
      <label>Temporary notification duration
        <Select value={notificationSeconds} onChange={(event) => {
          const duration = notificationDurations.find((value) => String(value) === event.currentTarget.value);
          if (duration === undefined) return;
          setDraft({ ...draft, notificationSeconds: duration });
          setStatus('');
        }}>
          {notificationDurations.map((value) => <option key={value} value={value}>
            {value === 'default' ? 'Default' : `${value} seconds`}
          </option>)}
        </Select>
      </label>
      <p>By default, Sonos notifications stay on the wall for 6 seconds and delivery alerts for 10 seconds. Calendar and departure reminders keep their own timing.</p>
    </fieldset>}
    {section === 'regional' && <fieldset className="system-preferences-fields" disabled={busy}>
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
    {!displayOnly && <Button type="submit" variant="primary" disabled={busy || !changed}>
      {busy ? 'Saving…' : 'Save settings'}
    </Button>}
    {status && <p role="status">{status}</p>}
  </form>;
}
