import { dismissDialog } from '../ui/dismissDialog';
import { useId } from 'react';
import { Button } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import { EditPinField } from './EditPinField';
import '../help/guide.css';
import type { useAdminAccess } from './useAdminAccess';

export function AdminUnlockDialog({ prompt, touch, onCancel }: {
  prompt: ReturnType<typeof useAdminAccess>['prompt'];
  touch?: boolean;
  onCancel?: () => void;
}) {
  const title = useId();
  const { dialog, clearPrompt, pinEntry, setPinEntry, busy, error, unlock } = prompt;
  return (
    <DialogPanel ref={dialog} className="security-dialog" aria-labelledby={title}
      onCancel={(event) => { if (busy) event.preventDefault(); else onCancel?.(); }} onClose={clearPrompt}>
      <form onSubmit={(event) => { event.preventDefault(); unlock(); }}>
        <h2 id={title}>Unlock Daylight</h2>
        <EditPinField value={pinEntry} onChange={setPinEntry} touch={touch} autoFocus />
        {error && <p role="alert">{error}</p>}
        <Button disabled={busy} onClick={() => { onCancel?.(); dismissDialog(dialog.current); }}>Cancel</Button>
        <Button variant="primary" type="submit" disabled={busy}>Unlock</Button>
      </form>
    </DialogPanel>
  );
}
