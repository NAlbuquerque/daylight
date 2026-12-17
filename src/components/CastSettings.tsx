import { useEffect, useState } from 'react';
import type { CastSettings as Settings } from '../domain/wallVideo';
import { Button, Input } from '../ui/Controls';
import type { AdminControls } from './useAdminAccess';

const endpoint = '/api/wall-video?view=cast';
const messages = {
  off: 'Casting is off.',
  waiting: 'Waiting for the Pi wall to connect.',
  starting: 'Connecting to YouTube…',
  ready: 'Close Settings, then tap Cast in YouTube on the same Wi-Fi.',
  failed: 'Casting is unavailable. Daylight will retry automatically. Check the Pi’s internet connection.',
};

export function CastSettings({ admin }: { admin: AdminControls }) {
  const [saved, setSaved] = useState<Settings>();
  const [draft, setDraft] = useState<Settings>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!admin.configured || busy) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const response = await fetch(endpoint, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) });
        if (!response.ok) throw new Error();
        const settings: Settings = await response.json();
        if (controller.signal.aborted) return;
        setSaved(settings);
        setDraft((current) => current ?? settings);
        if (settings.enabled) timer = setTimeout(read, settings.status === 'starting' ? 2000 : 10_000);
      } catch {
        if (!controller.signal.aborted) setError('Could not load casting settings.');
      }
    }
    void read();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [admin.configured, admin.unlocked, busy, reload]);

  async function apply() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft?.enabled ? draft : { ...draft, name: saved?.name }), signal: AbortSignal.timeout(5000),
      });
      if (response.status === 401) { admin.authorize(() => void apply(), true); return; }
      if (response.status === 400) { setError('Use letters, numbers, spaces, periods, underscores or hyphens.'); return; }
      if (response.status === 409) {
        setError('Casting settings changed elsewhere. Review the latest settings before applying again.');
      } else if (!response.ok) throw new Error();
      const settings = await response.json();
      setSaved(settings);
      setDraft(settings);
    } catch { setError('Could not confirm casting settings.'); }
    finally { setBusy(false); }
  }

  const changed = draft && (draft.enabled !== saved?.enabled || draft.name !== saved?.name);
  return <section className="cast-settings" aria-label="YouTube casting">
    <strong>YouTube casting · Experimental</strong>
    {!admin.configured ? <p>Set an edit PIN on the Pi to enable casting.</p> : draft && <>
      <p>Use only on a trusted home network. Anyone who can reach the receiver can play and control videos without a PIN.</p>
      <label><input type="checkbox" role="switch" checked={draft.enabled} disabled={busy}
        onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} /> Allow YouTube casting</label>
      {draft.enabled && <label>Device name<Input value={draft.name} maxLength={40} disabled={busy}
        onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>}
      <Button variant="primary" disabled={busy || (draft.enabled && !draft.name.trim()) || (!changed && saved?.status !== 'failed')}
        onClick={() => admin.authorize(() => void apply())}>
        {busy ? 'Applying…' : !changed && saved?.status === 'failed' ? 'Retry casting' : 'Apply casting settings'}
      </Button>
      {saved?.status && <p role="status">{messages[saved.status]}</p>}
    </>}
    {error && <p role="alert">{error}</p>}
    {error && !draft && <Button onClick={() => { setError(''); setReload(reload + 1); }}>Retry</Button>}
  </section>;
}
