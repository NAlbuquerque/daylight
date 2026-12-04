import { useEffect, useRef, useState } from 'react';
import { PhoneEditorAccess } from './PhoneEditorAccess';
import { Button } from '../ui/Controls';

export type AdminControls = {
  configured: boolean;
  unlocked: boolean;
  requestUnlock: (action?: () => void) => void;
  authorize: (action: () => void, force?: boolean) => void;
  lock: () => void;
  error: string;
};

type UpdateInfo = { current?: string; latest?: string; available?: boolean; enabled?: boolean; error?: string; status?: string };

export function AdminSettings({ admin }: { admin: AdminControls }) {
  const [info, setInfo] = useState<UpdateInfo>();
  const [checking, setChecking] = useState(true);
  const [checkCount, setCheckCount] = useState(0);
  const forceNextCheck = useRef(false);
  const [error, setError] = useState('');
  const [installing, setInstalling] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const url = forceNextCheck.current ? '/api/update?refresh=1' : '/api/update';
        forceNextCheck.current = false;
        const response = await fetch(url, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
        if (!response.ok) throw new Error('Update check unavailable.');
        const result = await response.json() as UpdateInfo;
        if (!controller.signal.aborted) {
          setInfo(result);
          if (installing && result.current && result.current === result.latest && !result.status?.startsWith('Installing')) {
            window.location.reload();
            return;
          }
          if (result.status?.startsWith('Update failed')) setInstalling(false);
        }
      } catch {
        if (!controller.signal.aborted && !installing) setInfo({ error: 'Update check unavailable.' });
      }
      if (!controller.signal.aborted) {
        setChecking(false);
        timer = setTimeout(check, installing ? 2500 : 60_000);
      }
    }
    void check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [installing, checkCount]);

  async function install() {
    setError('');
    try {
      const response = await fetch('/api/update', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(5000),
      });
      if (response.status === 401) { admin.authorize(() => void install(), true); return; }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not start the update.');
      setConfirm(false);
      setInstalling(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not start the update.');
    }
  }

  return <div className="admin-settings">
    <h4>App lock</h4>
    <p>{admin.configured ? admin.unlocked ? 'Daylight is unlocked on this browser.' : 'Daylight is locked.' : 'Set an edit PIN on the server to enable the app lock.'}</p>
    {admin.configured && (admin.unlocked ? <Button onClick={admin.lock}>Lock Daylight</Button> :
      <Button onClick={() => admin.requestUnlock()}>Unlock Daylight</Button>)}
    {admin.error && <p role="alert">{admin.error}</p>}
    <h4>Software update</h4>
    <p>{info?.current ? `Installed ${info.current}` : 'Installed version unavailable'}{info?.latest ? ` · Latest ${info.latest}` : ''}</p>
    <p role="status">{installing ? info?.status || 'Installing the update. Daylight may restart.' : checking ? 'Checking GitHub for updates…' : error || info?.error || info?.status
      || (info?.available ? 'An update is available.' : info?.latest ? 'Daylight is up to date.' : 'Checking GitHub for updates…')}</p>
    <Button disabled={checking || installing} onClick={() => {
      setChecking(true);
      setError('');
      forceNextCheck.current = true;
      setCheckCount((count) => count + 1);
    }}>Check for updates</Button>
    {info?.available && info.enabled && !installing && !checking && (confirm ? <div className="admin-update-actions">
      <Button onClick={() => setConfirm(false)}>Cancel</Button>
      <Button variant="primary" onClick={() => admin.authorize(() => void install())}>Install and restart</Button>
    </div> : <Button onClick={() => setConfirm(true)} disabled={!admin.configured}>Update Daylight</Button>)}
    {info?.available && !info.enabled && <p>Run the Pi installer once to enable updates from Settings.</p>}
    <PhoneEditorAccess />
    <h4>Browser</h4>
    <Button disabled={installing} onClick={() => window.location.reload()}>Reload browser</Button>
  </div>;
}
