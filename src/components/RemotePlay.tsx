import { Tv } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Input } from '../ui/Controls';
import type { AdminControls } from './useAdminAccess';

type ConsoleSettings = { nickname: string; host: string; revision: number; state: string };

export function RemotePlay({ admin, disabled, launcher }: { launcher?: boolean; admin: AdminControls; disabled: boolean }) {
  const [saved, setSaved] = useState<ConsoleSettings>();
  const [nickname, setNickname] = useState('');
  const [host, setHost] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const blocked = disabled || busy;
  const dirty = nickname !== saved?.nickname || host !== saved?.host;

  async function request(action?: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/remote-play', {
        signal: AbortSignal.timeout(5000),
        ...(action && { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, nickname: nickname.trim(), host: host.trim(), revision: saved?.revision }) }),
      });
      if (response.status === 401) { setSaved(undefined); admin.authorize(() => void request(), true); return; }
      const data = await response.json().catch(() => null);
      if (!response.ok && typeof data?.error === 'string') throw new Error(data.error);
      if (!response.ok || typeof data?.state !== 'string' || typeof data.nickname !== 'string'
        || typeof data.host !== 'string' || !Number.isInteger(data.revision)) {
        throw new Error('PS5 Remote Play is unavailable. Open Daylight on the Pi and check for updates.');
      }
      setSaved(data);
      setNickname(data.nickname);
      setHost(data.host);
      if (action === 'apply') setMessage('Console settings saved.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not reach the Pi.');
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (saved?.state !== 'pending' && saved?.state !== 'running') return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/remote-play', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) });
        if (!response.ok) throw new Error();
        const { state } = await response.json();
        if (!controller.signal.aborted) setSaved({ ...saved, state });
      } catch {
        if (!controller.signal.aborted) setError('Could not check the session. Reload to retry.');
      }
    }, 3000);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [saved]);

  const running = saved?.state === 'running';
  const available = saved?.state === 'ready' || saved?.state === 'failed';
  return <section className="remote-play" aria-label="PS5 Remote Play">
    {!admin.configured ? <p>Set an edit PIN to use PS5 Remote Play.</p> :
      !saved || !admin.unlocked ? <Button className={launcher ? 'remote-play-launch' : undefined}
        variant={launcher ? 'soft' : 'secondary'} disabled={blocked} onClick={() => admin.authorize(() => void request())}>
        {launcher && <Tv size={36} aria-hidden="true" />}PS5 Remote Play
      </Button> :
      <>
        <strong>PS5 Remote Play</strong>
        <p role="status">{running ? 'Chiaki-ng is open on the Pi. Quit it to return to Daylight.'
          : saved.state === 'pending' ? 'Waiting for the Pi…'
          : saved.state === 'missing' ? 'Install Chiaki-ng on the Pi, then reload.'
          : saved.state === 'offline' ? 'Start the latest Daylight kiosk launcher on the Pi.'
          : saved.state === 'failed' ? 'Chiaki-ng exited with an error. Check pairing and the console address.'
          : 'Open Chiaki-ng on the Pi to pair your PS5 and adjust video settings. Enter the registered name and address for fullscreen play.'}</p>
        {available && <Button disabled={blocked || dirty} onClick={() => void request('setup')}>Open Chiaki-ng on Pi</Button>}
        {saved.state !== 'pending' && !running && <>
          <label>Console nickname<Input disabled={busy} maxLength={32} placeholder="PS5-123" value={nickname} onChange={e => setNickname(e.target.value)} /></label>
          <label>PS5 IP address<Input disabled={busy} placeholder="192.168.1.42" value={host} onChange={e => setHost(e.target.value)} /></label>
          <div className="shutdown-actions">
            <Button disabled={blocked || !dirty} onClick={() => void request('apply')}>Apply</Button>
            <Button variant="primary" disabled={blocked || dirty || !saved.host || !available} onClick={() => void request('play')}>Play PS5</Button>
          </div>
        </>}
        {running && <Button disabled={blocked} onClick={() => void request('stop')}>Close Chiaki-ng on Pi</Button>}
        <Button variant="quiet" disabled={blocked} onClick={() => void request()}>{dirty ? 'Discard and reload' : 'Reload'}</Button>
      </>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </section>;
}
