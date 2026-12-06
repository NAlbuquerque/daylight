import { Power } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../ui/Controls';
import type { AdminControls } from './useAdminAccess';

export type ShutdownStatus = { startedAt: number; shutdownEnabled: boolean; shutdownPending: boolean };

export function ShutdownControl({ admin, disabled, phoneStatus }: {
  admin: AdminControls;
  disabled?: boolean;
  phoneStatus?: { system?: ShutdownStatus; connected?: boolean };
}) {
  const [wallStatus, setWallStatus] = useState<ShutdownStatus>();
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [accepted, setAccepted] = useState<{ startedAt: number; previous?: ShutdownStatus }>();
  const [error, setError] = useState('');
  const onWall = !phoneStatus;
  const unlocked = admin.unlocked;
  const system = onWall ? wallStatus : phoneStatus.system;

  useEffect(() => {
    if (!onWall) return;
    const controller = new AbortController();
    async function check() {
      try {
        const response = await fetch('/api/system', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) });
        if (!response.ok) return;
        const status = await response.json() as ShutdownStatus;
        if (!controller.signal.aborted) setWallStatus(status);
      } catch { /* The connection normally closes during shutdown. */ }
    }
    const timer = setTimeout(check, accepted ? 12_000 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [onWall, accepted, unlocked]);

  const checkedAfterRequest = accepted && system && accepted.previous !== system;
  const failed = checkedAfterRequest && !system.shutdownPending && system.startedAt === accepted.startedAt;
  const waiting = system?.shutdownPending || (accepted && !checkedAfterRequest);
  const blocked = disabled || sending || waiting || phoneStatus?.connected === false;

  async function requestShutdown() {
    setSending(true);
    setError('');
    setAccepted(undefined);
    try {
      const response = await fetch('/api/shutdown', { method: 'POST', signal: AbortSignal.timeout(5000) });
      if (response.status === 401) { admin.authorize(() => void requestShutdown(), true); return; }
      const result = await response.json() as { startedAt: number; error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not request shutdown.');
      setConfirm(false);
      setAccepted({ startedAt: result.startedAt, previous: system });
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not request shutdown.');
    } finally {
      setSending(false);
    }
  }

  return <>
    {system && !system.shutdownEnabled && <p>Run the Pi installer to enable shutdown.</p>}
    {system?.shutdownEnabled && !admin.configured && <p>Set an edit PIN on the Pi to enable shutdown.</p>}
    {system?.shutdownEnabled && admin.configured && (confirm ? <div className="shutdown-actions">
      <p>The Raspberry Pi and wall display will go offline. Use the Pi’s power button to turn it back on.</p>
      <Button disabled={sending} onClick={() => setConfirm(false)}>Cancel</Button>
      <Button variant="primary" disabled={blocked} onClick={() => admin.authorize(() => void requestShutdown())}>
        Confirm shutdown
      </Button>
    </div> : <Button disabled={blocked} onClick={() => { setConfirm(true); setError(''); setAccepted(undefined); }}>
      <Power size={18} aria-hidden="true" /> Shut down Pi
    </Button>)}
    {waiting && <p role="status">Shutdown requested. Use the Pi’s power button to turn it back on.</p>}
    {(error || failed) && <p role="alert">{error || 'The Pi is still online. Check the shutdown service log or try again.'}</p>}
  </>;
}
