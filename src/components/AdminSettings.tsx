import { Skeleton } from '../ui/Skeleton';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { KioskControl } from './KioskControl';
import { PhoneConsoleAccess } from './PhoneConsoleAccess';
import { ShutdownControl } from './ShutdownControl';
import { Button } from '../ui/Controls';
import type { AdminControls } from './useAdminAccess';
import './release-notes.css';

const Markdown = lazy(() => import('react-markdown'));

type UpdateInfo = {
  current?: string;
  latest?: string;
  available?: boolean;
  enabled?: boolean;
  updating?: boolean;
  error?: string;
  status?: string;
  releaseNotes?: string;
};

export function ReleaseControls({ admin, showInstalled = true, restarting = false, onUpdateBusyChange }: {
  admin: AdminControls;
  showInstalled?: boolean;
  restarting?: boolean;
  onUpdateBusyChange?: (busy: boolean) => void;
}) {
  const [info, setInfo] = useState<UpdateInfo>();
  const [checking, setChecking] = useState(true);
  const [checkCount, setCheckCount] = useState(0);
  const forceNextCheck = useRef(false);
  const [error, setError] = useState('');
  const [installation, setInstallation] = useState<{ previous?: string; deadline: number }>();
  const [submitting, setSubmitting] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      let infoUpdating = false;
      try {
        const url = forceNextCheck.current ? '/api/update?refresh=1' : '/api/update';
        forceNextCheck.current = false;
        const response = await fetch(url, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
        if (!response.ok) throw new Error('Update check unavailable.');
        const result = await response.json() as UpdateInfo;
        infoUpdating = result.updating === true;
        if (!controller.signal.aborted) {
          setInfo(result);
          if (installation && result.current && result.current !== installation.previous && !result.updating) {
            window.location.reload();
            return;
          }
          if (installation && !result.updating && result.status?.startsWith('Update failed')) {
            setInstallation(undefined);
            return;
          }
        }
      } catch {
        if (!controller.signal.aborted && !installation) setInfo((current) => ({ ...current, error: 'Update check unavailable.' }));
      }
      if (!controller.signal.aborted) {
        setChecking(false);
        if (installation && Date.now() >= installation.deadline) {
          setError('Could not confirm the update. Check the installed version when Daylight is back online.');
          setInstallation(undefined);
          return;
        }
        timer = setTimeout(check, installation || infoUpdating ? 2500 : 60_000);
      }
    }
    void check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [installation, checkCount]);

  const installing = !!installation || !!info?.updating;

  useEffect(() => {
    onUpdateBusyChange?.(installing || submitting);
  }, [installing, submitting, onUpdateBusyChange]);

  async function install() {
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('/api/update', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(5000),
      });
      if (response.status === 401) { admin.authorize(() => void install(), true); return; }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not start the update.');
      setConfirm(false);
      setInstallation({ previous: info?.current, deadline: Date.now() + 180_000 });
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not start the update.');
    } finally {
      setSubmitting(false);
    }
  }

  return <>
    {!info && checking ? <Skeleton label="Checking for updates" /> : showInstalled
      ? <p>{info?.current ? `Installed ${info.current}` : 'Installed version unavailable'}{info?.latest ? ` · Latest ${info.latest}` : ''}</p>
      : info?.latest && <p>Latest release {info.latest}</p>}
    {(info || !checking) && <p role="status">{installing ? info?.updating ? info.status : 'Installing the update. Daylight may restart.' : error || info?.error || info?.status
      || (info?.available ? 'An update is available.' : info?.latest ? 'Daylight is up to date.' : 'Release information unavailable.')}</p>}
    {info?.available && (info.releaseNotes ? <details key={info.latest} className="release-notes">
      <summary>What’s new in {info.latest}</summary>
      <div className="release-notes-content">
        <Suspense fallback={<Skeleton label="Loading release notes" />}>
          <Markdown skipHtml disallowedElements={['img']} urlTransform={(url) => url.startsWith('https://') ? url : undefined}
            components={{ a: ({ href, children }) => href ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <>{children}</> }}>
            {info.releaseNotes}
          </Markdown>
        </Suspense>
      </div>
    </details> : <p>Release notes are unavailable.</p>)}
    <Button disabled={checking || installing || submitting || restarting} onClick={() => {
      setChecking(true);
      setError('');
      forceNextCheck.current = true;
      setCheckCount((count) => count + 1);
    }}>Check for updates</Button>
    {info?.available && info.enabled && !installing && !checking && (confirm ? <div className="admin-update-actions">
      <Button disabled={submitting} onClick={() => setConfirm(false)}>Cancel</Button>
      <Button variant="primary" disabled={submitting || restarting} onClick={() => admin.authorize(() => void install())}>Install and restart</Button>
    </div> : <Button onClick={() => setConfirm(true)} disabled={!admin.configured || restarting}>Update Daylight</Button>)}
    {info?.available && !info.enabled && <p>Run the Pi installer once to enable updates from Settings.</p>}
  </>;
}

export function AdminSettings({ admin, phoneAddresses }: { admin: AdminControls; phoneAddresses?: string[] }) {
  const [updating, setUpdating] = useState(false);
  return <div className="admin-settings">
    <h4>Browser</h4>
    <KioskControl admin={admin} />
    <Button onClick={() => window.location.reload()}>Reload browser</Button>
    <h4>App lock</h4>
    <p>{admin.configured ? admin.unlocked ? 'Daylight is unlocked on this browser.' : 'Daylight is locked.' : 'Set an edit PIN on the server to enable the app lock.'}</p>
    {admin.configured && (admin.unlocked ? <Button onClick={admin.lock}>Lock Daylight</Button> :
      <Button onClick={() => admin.requestUnlock()}>Unlock Daylight</Button>)}
    {admin.error && <p role="alert">{admin.error}</p>}
    <h4>Software update</h4>
    <ReleaseControls admin={admin} onUpdateBusyChange={setUpdating} />
    <h4>Raspberry Pi</h4>
    <ShutdownControl admin={admin} disabled={updating} />
    <PhoneConsoleAccess addresses={phoneAddresses} />
  </div>;
}
