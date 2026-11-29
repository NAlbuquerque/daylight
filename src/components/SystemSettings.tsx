import { ArrowLeft, CircleHelp, ChevronRight } from 'lucide-react';
import { useRef, useState, type Ref } from 'react';
import { HelpGuide } from '../help/HelpGuide';
import { AppearanceControl } from '../ui/AppearanceControl';
import { Button } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';

export function SystemSettings({ dialogRef, onClose }: { dialogRef: Ref<HTMLDialogElement>; onClose: () => void }) {
  const [help, setHelp] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  const helpButton = useRef<HTMLButtonElement>(null);

  return (
    <DialogPanel ref={dialogRef} className="system-settings" aria-labelledby="system-settings-title"
      onClose={() => { setHelp(false); onClose(); }}>
      <header className="system-settings-header">
        {help ? (
          <Button ref={back} variant="quiet" aria-label="Back to system settings"
            onClick={() => { setHelp(false); requestAnimationFrame(() => helpButton.current?.focus()); }}>
            <ArrowLeft size={20} aria-hidden="true" />
          </Button>
        ) : null}
        <h2 id="system-settings-title">{help ? 'Features at a glance' : 'System Settings'}</h2>
        <form method="dialog"><Button type="submit">Close</Button></form>
      </header>
      {help ? <HelpGuide /> : (
        <div className="system-settings-rows">
          <AppearanceControl />
          <Button ref={helpButton} variant="quiet" onClick={() => {
            setHelp(true);
            requestAnimationFrame(() => back.current?.focus());
          }}>
            <CircleHelp size={20} aria-hidden="true" /> Help <ChevronRight size={18} aria-hidden="true" />
          </Button>
        </div>
      )}
    </DialogPanel>
  );
}
