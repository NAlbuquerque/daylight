import { Gamepad2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, DialogCloseButton } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import { ShutdownControl, type ShutdownStatus } from './ShutdownControl';
import type { AdminControls } from './useAdminAccess';

export function GamesLauncher({ admin, active, initiallyOpen = false }: { admin: AdminControls; active: boolean; initiallyOpen?: boolean }) {
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(initiallyOpen);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void fetch('/api/system', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) })
      .then(async response => response.ok ? await response.json() as ShutdownStatus : undefined)
      .then(status => { if (!controller.signal.aborted) setReady(status?.gamingDrive === 'ready' || (!!status?.remotePlay && !['offline', 'missing'].includes(status.remotePlay))); })
      .catch(() => { if (!controller.signal.aborted) setReady(false); });
    return () => controller.abort();
  }, [active]);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  return <>
    {ready && <Button variant="quiet" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Gamepad2 size={23} aria-hidden="true" />
      <span>Games</span>
    </Button>}
    {open && createPortal(
      <DialogPanel ref={dialog} className="wall-app-picker games-launch-dialog" aria-labelledby="games-title" onClose={() => setOpen(false)}>
        <header>
          <h2 id="games-title">Launch Games?</h2>
          <form method="dialog"><DialogCloseButton /></form>
        </header>
        <ShutdownControl admin={admin} closeGames={() => dialog.current?.close()} />
      </DialogPanel>, document.body)}
  </>;
}
