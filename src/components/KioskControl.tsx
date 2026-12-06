import { useEffect, useState } from 'react';
import { Button } from '../ui/Controls';
import type { AdminControls } from './useAdminAccess';

type BrowserMode = 'kiosk' | 'window';
type KioskStatus = { mode?: BrowserMode; switching: boolean };

export function KioskControl({ admin }: { admin: AdminControls }) {
  const [status, setStatus] = useState<KioskStatus>();
  const [transition, setTransition] = useState<{ mode: BrowserMode }>();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function readStatus() {
      try {
        const response = await fetch('/api/kiosk', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw new Error();
        const latest = await response.json() as KioskStatus;
        if (controller.signal.aborted) return;
        setStatus(latest);
        if (latest.switching) timer = setTimeout(readStatus, 2000);
        else if (transition && latest.mode !== transition.mode) {
          setError('Chromium could not confirm the mode change.');
        }
      } catch {
        if (transition && !controller.signal.aborted) {
          setStatus((current) => current && { ...current, switching: false });
          setError('Could not check Chromium. Try again.');
        }
      }
    }
    void readStatus();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [transition]);

  async function changeMode(mode: BrowserMode) {
    setError('');
    setSubmitting(true);
    try {
      const response = await fetch(`/api/kiosk?mode=${mode}`, { method: 'POST', signal: AbortSignal.timeout(5000) });
      if (response.status === 401) {
        admin.authorize(() => void changeMode(mode), true);
        return;
      }
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || 'Could not change kiosk mode.');
      }
      const result = await response.json() as Pick<KioskStatus, 'switching'>;
      setStatus((current) => current && { ...current, switching: result.switching });
      setTransition({ mode });
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not change kiosk mode.');
    } finally {
      setSubmitting(false);
    }
  }

  const nextMode = status?.mode === 'kiosk' ? 'window' : 'kiosk';
  return <>
    {status?.mode && <Button disabled={submitting || status.switching}
      onClick={() => admin.authorize(() => void changeMode(nextMode))}>
      {nextMode === 'window' ? 'Exit kiosk mode' : 'Enter kiosk mode'}
    </Button>}
    {status?.switching && <p role="status">Reopening Chromium…</p>}
    {error && <p role="alert">{error}</p>}
  </>;
}
