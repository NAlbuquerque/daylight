import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PhoneConsoleAccess } from '../../components/PhoneConsoleAccess';
import { Button } from '../../ui/Controls';
import { DialogPanel } from '../../ui/Panel';

function BackupDialog({ token, close }: { token: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [origins, setOrigins] = useState<string[]>();
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const timer = setTimeout(() => node.close(), 60000);
    const controller = new AbortController();
    // The Pi's address can change while the wall stays open. Read it when requested.
    void fetch('/api/ui-config', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) })
      .then(async response => {
        if (!response.ok) throw new Error();
        const { partyOrigins } = await response.json();
        if (!controller.signal.aborted) setOrigins(partyOrigins ?? []);
      }).catch(() => { if (!controller.signal.aborted) setOrigins([]); });
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);
  return createPortal(<DialogPanel ref={dialog} className="wifi-code party-backup" data-wall="true"
    aria-label="Alternate party code" onClose={close}>
    <h2>Join the photo wall</h2>
    {!origins ? <p role="status">Checking the Pi’s address…</p> : origins.length ? <>
      <PhoneConsoleAccess addresses={origins} view="upload" uploadKey={token} />
      <p>On the same Wi-Fi, scan this code to connect directly to the Pi.</p>
      {origins.length > 1 && <p>If it won’t open, choose another address and scan again.</p>}
    </> : <p role="alert">No alternate address available. Check the Pi’s network connection.</p>}
    <Button onClick={() => dialog.current?.close()}>Close</Button>
  </DialogPanel>, document.body);
}

export function PartyBackupCode({ token }: { token: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button aria-haspopup="dialog" onClick={() => setOpen(true)}>Try another code</Button>
    {open && <BackupDialog token={token} close={() => setOpen(false)} />}
  </>;
}
