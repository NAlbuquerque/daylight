import { useEffect, useRef, useState } from 'react';
import type { AdminControls } from './useAdminAccess';

export type UpdateInfo = {
  current?: string;
  latest?: string;
  available?: boolean;
  enabled?: boolean;
  updating?: boolean;
  error?: string;
  status?: string;
  checkedAt?: number;
  elapsedSeconds?: number;
  stalled?: boolean;
  releaseNotes?: string;
};

export function useSoftwareUpdate(active: boolean, admin: AdminControls) {
  const [info, setInfo] = useState<UpdateInfo>();
  const [checking, setChecking] = useState(true);
  const [checkCount, setCheckCount] = useState(0);
  const forceNextCheck = useRef(false);
  const [error, setError] = useState('');
  const [installation, setInstallation] = useState<{ previous?: string; deadline: number }>();
  const [reconnecting, setReconnecting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const monitoring = active || !!installation;

  useEffect(() => {
    if (!monitoring) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      let stalled = false;
      try {
        const url = forceNextCheck.current ? '/api/update?refresh=1' : '/api/update';
        forceNextCheck.current = false;
        const response = await fetch(url, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
        if (!response.ok) throw new Error('Update check unavailable.');
        const result = await response.json() as UpdateInfo;
        stalled = result.stalled === true;
        if (!controller.signal.aborted) {
          setReconnecting(false);
          setInfo(result);
          if (result.updating && !installation) {
            setInstallation({ deadline: Date.now() + 180_000 });
          }
          if (installation?.previous && result.current && result.current !== installation.previous && !result.updating) {
            window.location.reload();
            return;
          }
          if (installation && !result.updating) {
            setError(result.status ? '' : 'The updater stopped without a result. Check the Pi service log.');
            setInstallation(undefined);
            return;
          }
        }
      } catch {
        if (controller.signal.aborted) return;
        if (installation) setReconnecting(true);
        else setInfo((previous) => ({ current: previous?.current, error: 'Could not check for updates. Check your connection to Daylight.' }));
      }
      if (!controller.signal.aborted) {
        setChecking(false);
        if (stalled || (installation && Date.now() >= installation.deadline)) {
          stalled = true;
          setError('No update result after 3 minutes. Check the daylight-update service log on the Pi.');
        }
        timer = setTimeout(check, stalled ? 15_000 : installation ? 1500 : 60_000);
      }
    }
    void check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [installation, checkCount, monitoring]);

  const installing = !!installation || !!info?.updating;

  async function install() {
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('/api/update', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(8000),
      });
      if (response.status === 401) { admin.authorize(() => void install(), true); return; }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not start the update.');
      setInstallation({ previous: info?.current, deadline: Date.now() + 180_000 });
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not start the update.');
    } finally {
      setSubmitting(false);
    }
  }

  function refresh() {
    setChecking(true);
    setError('');
    forceNextCheck.current = true;
    setCheckCount((count) => count + 1);
  }

  return {
    info, checking, installing, submitting, reconnecting, error, refresh, install,
    busy: installing || submitting,
    available: !!info?.available && !!info.latest && !installing && !submitting,
  };
}
