import { Power, RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../ui/Controls';
import type { AdminControls } from './useAdminAccess';

type PowerAction = 'reboot' | 'shutdown';
export type ShutdownStatus = {
  startedAt: number;
  shutdownEnabled: boolean;
  shutdownPending: boolean;
  rebootEnabled: boolean;
  rebootPending: boolean;
};

export function ShutdownControl({ admin, disabled, phoneStatus }: {
  admin: AdminControls;
  disabled?: boolean;
  phoneStatus?: { system?: ShutdownStatus; connected?: boolean };
}) {
  const [wallStatus, setWallStatus] = useState<ShutdownStatus | null>();
  const [confirm, setConfirm] = useState<PowerAction>();
  const [sending, setSending] = useState(false);
  const [accepted, setAccepted] = useState<{ startedAt: number; action: PowerAction; previous?: ShutdownStatus }>();
  const [error, setError] = useState('');
  const onWall = !phoneStatus;
  const unlocked = admin.unlocked;
  const system = onWall ? wallStatus ?? undefined : phoneStatus.system;

  useEffect(() => {
    if (!onWall) return;
    const controller = new AbortController();
    async function check() {
      try {
        const response = await fetch('/api/system', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) });
        if (!response.ok) throw new Error('Power controls unavailable.');
        const status = await response.json() as ShutdownStatus;
        if (!controller.signal.aborted) setWallStatus(status);
      } catch {
        // During a reboot, keep the pending state until the Pi reconnects.
        if (!controller.signal.aborted && !accepted) setWallStatus(null);
      }
    }
    const timer = setTimeout(check, accepted ? 12_000 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [onWall, accepted, unlocked]);

  const checkedAfterRequest = accepted && system && accepted.previous !== system;
  const pending = system?.rebootPending || system?.shutdownPending;
  const failed = checkedAfterRequest && !pending && system.startedAt === accepted.startedAt;
  const waiting = pending || (accepted && !checkedAfterRequest);
  const blocked = disabled || sending || waiting || phoneStatus?.connected === false;
  const rebooting = system?.rebootPending || accepted?.action === 'reboot';

  async function requestPower(action: PowerAction) {
    setSending(true);
    setError('');
    setAccepted(undefined);
    try {
      const response = await fetch('/api/' + action, { method: 'POST', signal: AbortSignal.timeout(5000) });
      if (response.status === 401) { admin.authorize(() => void requestPower(action), true); return; }
      const result = await response.json() as { startedAt: number; error?: string };
      if (!response.ok) throw new Error(result.error || `Could not request ${action}.`);
      setConfirm(undefined);
      setAccepted({ action, startedAt: result.startedAt, previous: system });
    } catch (error) {
      setError(error instanceof Error ? error.message : `Could not request ${action}.`);
    } finally {
      setSending(false);
    }
  }

  function choose(action: PowerAction) {
    setConfirm(action);
    setError('');
    setAccepted(undefined);
  }

  if (!system && onWall) return <p role="status">
    {wallStatus === null ? 'Could not reach the Pi. Reopen this page to try again.' : 'Checking power controls…'}
  </p>;
  if (!system) return null;
  const enabled = system.shutdownEnabled || system.rebootEnabled;
  return <>
    {!system.rebootEnabled && <p>Run the latest Pi installer once to enable {enabled ? 'reboot' : 'power controls'}.</p>}
    {enabled && !admin.configured && <p>Set an edit PIN on the Pi to enable power controls.</p>}
    {enabled && admin.configured && (confirm ? <div className="shutdown-actions">
      <p>{confirm === 'reboot'
        ? 'The Raspberry Pi will restart. The wall and phone console will disconnect until it comes back online.'
        : 'The Raspberry Pi and wall display will go offline. Use the Pi’s power button to turn it back on.'}</p>
      <Button disabled={sending} onClick={() => setConfirm(undefined)}>Cancel</Button>
      <Button variant="primary" disabled={blocked} onClick={() => admin.authorize(() => void requestPower(confirm))}>
        Confirm {confirm}
      </Button>
    </div> : <div className="shutdown-actions">
      {system.rebootEnabled && <Button disabled={blocked} onClick={() => choose('reboot')}>
        <RotateCw size={18} aria-hidden="true" /> Reboot Pi
      </Button>}
      {system.shutdownEnabled && <Button disabled={blocked} onClick={() => choose('shutdown')}>
        <Power size={18} aria-hidden="true" /> Shut down Pi
      </Button>}
    </div>)}
    {waiting && <p role="status">{rebooting ? 'Reboot requested. Waiting for the Pi to reconnect…'
      : 'Shutdown requested. Use the Pi’s power button to turn it back on.'}</p>}
    {checkedAfterRequest && rebooting && !pending && !failed && <p role="status">The Pi is back online.</p>}
    {(error || failed) && <p role="alert">{error || 'The Pi is still online. Check the power service log or try again.'}</p>}
  </>;
}
