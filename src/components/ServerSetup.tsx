import { musicEnabled, type MusicSettings, type MusicProvider } from '../domain/uiConfig';
import { SettingChoices } from '../ui/SettingChoices';
import { Button } from '../ui/Controls';
import type { AdminControls } from './useAdminAccess';
import { Skeleton } from '../ui/Skeleton';
import { useEffect, useState } from 'react';
import type { ShutdownStatus } from './ShutdownControl';

const driveLabels = {
  ready: 'Drive connected',
  missing: 'No USB drive detected',
  multiple: 'Multiple USB drives',
  unsupported: 'Unsupported system',
  error: 'Drive check failed',
};

export function ServerSetup({ admin, system, phone = false }: { admin: AdminControls; system?: ShutdownStatus | null; phone?: boolean }) {
  const [music, setMusic] = useState<MusicSettings>();
  const drive = system?.gamingDrive;
  const batocera = drive ? driveLabels[drive] : system === undefined ? 'Checking…' : system ? 'Not configured' : 'Unavailable';
  const [rows, setRows] = useState<{ label: string; value: string }[] | null>();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/ui-config', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw new Error('Server setup unavailable');
        const { setup, music } = await response.json();
        if (!Array.isArray(setup)) throw new Error('Server setup unavailable');
        if (!controller.signal.aborted) {
          setRows(setup);
          setMusic(music);
        }
      } catch {
        if (!controller.signal.aborted) setRows(null);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  if (!rows) return rows === null ? <p role="status">Server setup is unavailable.</p> : <Skeleton label="Loading server setup" />;
  return (
    <div className="server-setup">
      {music && <MusicControls initial={music} admin={admin} />}
      <dl>
        {rows.filter(row => !music || !['MusicBrainz', 'Gemini liner notes'].includes(row.label)).map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        <div><dt>Batocera</dt><dd>{batocera}</dd></div>
      </dl>
      <p>{!phone && 'Manage iCloud calendars in the phone console under Settings → Integrations. '}Change credentials in the server environment and restart Daylight.</p>
    </div>
  );
}

const providers = [
  { id: 'gemini', label: 'Gemini liner notes', missing: 'Add a Gemini API key on the Pi to enable stories.',
    detail: 'Shares track details with Wikipedia and Gemini for stories. Gemini usage may cost money.' },
  { id: 'musicBrainz', label: 'MusicBrainz', missing: 'Add a MusicBrainz contact on the Pi to enable credits and artwork.',
    detail: 'Looks up credits and release dates on MusicBrainz and sleeve scans from the Cover Art Archive.' },
] as const;

function MusicControls({ initial, admin }: { initial: MusicSettings; admin: AdminControls }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial.overrides);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const changed = providers.some(({ id }) => draft[id] !== saved.overrides[id]);

  async function apply() {
    setBusy(true);
    setStatus('');
    try {
      const response = await fetch('/api/music-settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: saved.revision, overrides: draft }), signal: AbortSignal.timeout(5000),
      });
      if (response.status === 401) { admin.authorize(() => void apply(), true); return; }
      const result = await response.json();
      if (!response.ok && response.status !== 409) throw new Error(result.error || 'Could not save music settings.');
      const latest = response.ok ? result : result.latest;
      setDraft(latest.overrides);
      setSaved(latest);
      setStatus(response.ok ? 'Music settings saved to the Pi.' : result.error);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save music settings.');
    } finally { setBusy(false); }
  }

  function choices(id: MusicProvider) {
    return [
      { value: 'default', label: 'Default' },
      { value: 'on', label: 'On', disabled: !saved.available[id] },
      { value: 'off', label: 'Off' },
    ] as const;
  }

  return <fieldset className="music-settings" disabled={busy}>
    <legend>Sonos music information</legend>
    {providers.map(({ id, label, missing, detail }) => <div key={id}>
      <SettingChoices label={label} options={choices(id)} value={draft[id]}
        onChange={value => { setDraft({ ...draft, [id]: value }); setStatus(''); }} />
      <p>{saved.available[id]
        ? <>Currently {musicEnabled(saved, id) ? 'on' : 'off'} · Pi default {saved.defaults[id] ? 'on' : 'off'}. {detail}</>
        : missing}</p>
    </div>)}
    <Button variant="primary" disabled={!changed} onClick={() => admin.authorize(() => void apply())}>
      {busy ? 'Applying…' : 'Apply music settings'}
    </Button>
    {status && <p role="status">{status}</p>}
  </fieldset>;
}
