import { version } from '../../package.json';
import { useState } from 'react';
import { Button } from '../ui/Controls';
import type { AdminControls } from './useAdminAccess';
import { ReleaseHistory, ReleaseNotes } from './ReleaseHistory';
import type { useSoftwareUpdate } from './useSoftwareUpdate';
import './software-update.css';

export function UpdateBadge() {
  return <strong className="update-badge" aria-label="Update available">New</strong>;
}

export function ReleaseControls({ admin, update, installedVersion, restarting = false }: {
  admin: AdminControls;
  update: ReturnType<typeof useSoftwareUpdate>;
  installedVersion?: string;
  restarting?: boolean;
}) {
  const { info, checking, submitting, installing, reconnecting, error, available, install, refresh } = update;
  const [confirmedVersion, setConfirmedVersion] = useState<string>();
  const current = info?.current || installedVersion || `v${version}`;
  const message = submitting ? 'Requesting installation on the Pi…'
    : error ? error
    : installing ? reconnecting ? 'Reconnecting to Daylight after restart…'
      : info?.updating ? info.status : 'Waiting for the Pi updater to start…'
    : checking ? 'Checking GitHub for a verified release…'
    : info?.error ? `Update check failed. ${info.error}`
    : available ? ''
    : info?.latest ? 'Daylight is up to date.' : 'Release information unavailable.';

  return <>
    <div className="update-summary" role="status">
      <dl className="update-versions">
        <div><dt>Running now</dt><dd>{current}</dd></div>
        {available && <div className="update-target"><dt>Update available</dt><dd>{info?.latest}</dd></div>}
      </dl>
      {message && <p>{message}</p>}
    </div>
    {info?.updating && !reconnecting && info.elapsedSeconds !== undefined &&
      <p>{info.elapsedSeconds} {info.elapsedSeconds === 1 ? 'second' : 'seconds'} elapsed</p>}
    {!installing && !checking && info?.checkedAt && <p>Last checked {new Date(info.checkedAt).toLocaleString()}</p>}
    <div className="admin-update-actions">
      {available && info?.enabled && !checking && (confirmedVersion === info.latest ? <>
        <Button variant="primary" disabled={restarting} onClick={() => admin.authorize(() => {
          setConfirmedVersion(undefined);
          void install();
        })}>Install and restart</Button>
        <Button onClick={() => setConfirmedVersion(undefined)}>Cancel</Button>
      </> : <Button variant="primary" onClick={() => setConfirmedVersion(info.latest)}
        disabled={!admin.configured || restarting}>Update to {info.latest}</Button>)}
      {!installing && !submitting && <Button disabled={checking || restarting} onClick={() => {
        setConfirmedVersion(undefined);
        refresh();
      }}>Check for updates</Button>}
    </div>
    {available && !info?.enabled && <p>Run the Pi installer once to enable updates from Settings.</p>}
    {!installing && !submitting && info?.status && <p>
      Last installation: {info.status}
      {info.status.startsWith('Update failed') && ' See Activity → General log for details.'}
    </p>}
    {available && info && (info.releaseNotes ? <details key={info.latest} className="release-notes">
      <summary>What’s new in {info.latest}</summary>
      <ReleaseNotes notes={info.releaseNotes} />
    </details> : <p>Release notes are unavailable.</p>)}
    <ReleaseHistory />
  </>;
}

export function AppLock({ admin }: { admin: AdminControls }) {
  return <>
    <p>{admin.configured ? admin.unlocked ? 'Daylight is unlocked on this browser.' : 'Daylight is locked.' : 'Set an edit PIN on the server to enable the app lock.'}</p>
    {admin.configured && (admin.unlocked ? <Button onClick={admin.lock}>Lock Daylight</Button> :
      <Button onClick={() => admin.requestUnlock()}>Unlock Daylight</Button>)}
    {admin.error && <p role="alert">{admin.error}</p>}
  </>;
}
