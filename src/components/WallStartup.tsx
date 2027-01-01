import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { version } from '../../package.json';
import type { UpdateInfo } from './useSoftwareUpdate';

type Services = Record<string, string | false>;

export function WallStartup({ host, services }: { host: HTMLElement; services: Services }) {
  const [update, setUpdate] = useState<UpdateInfo>();
  const [open, setOpen] = useState(true);
  const [notice, setNotice] = useState(true);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const deadline = setTimeout(() => setOpen(false), Math.max(0, 10000 - performance.now()));
    void fetch('/api/update', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const info = await response.json() as UpdateInfo;
        if (!controller.signal.aborted) setUpdate(info);
      })
      .catch(() => { if (!controller.signal.aborted) setUpdate({ error: 'Unavailable' }); });
    return () => { clearTimeout(deadline); controller.abort(); };
  }, [open]);

  const checks = Object.entries({ ...services, Updates: !update ? 'loading' : update.error ? 'offline' : 'ready' })
    .filter(([, status]) => status);
  const pending = checks.filter(([, status]) => status === 'loading').map(([name]) => name);
  const failed = checks.filter(([, status]) => ['offline', 'unavailable', 'wall-only'].includes(String(status)))
    .map(([name]) => name);

  useEffect(() => {
    if (!open || pending.length) return;
    const timer = setTimeout(() => setOpen(false), 1100);
    return () => clearTimeout(timer);
  }, [open, pending.length]);

  useLayoutEffect(() => {
    if (open) return;
    host.parentElement?.remove();
    document.getElementById('root')!.inert = false;
    const timer = setTimeout(() => setNotice(false), 8000);
    return () => clearTimeout(timer);
  }, [host, open]);

  if (!open) {
    if (!notice || !(pending.length || failed.length)) return null;
    return <div role="status" className="startup-notice">
      {!!failed.length && <div>Unavailable at startup: {failed.join(', ')}</div>}
      {!!pending.length && <div>Still loading: {pending.join(', ')}</div>}
    </div>;
  }

  const result = !update ? 'Checking for updates…' : update.error ? 'Update check unavailable'
    : update.updating ? 'Updating…' : update.available ? update.latest + ' available' : 'Up to date';
  return createPortal(<>
    Version {update?.current?.replace(/^v/, '') || version} · {result}
    <progress aria-label="Startup progress" max={checks.length} value={checks.length - pending.length} />
    {pending.length ? 'Loading ' + pending.join(', ') + '…' : failed.length ? 'Unavailable: ' + failed.join(', ') : 'Ready'}
  </>, host);
}
