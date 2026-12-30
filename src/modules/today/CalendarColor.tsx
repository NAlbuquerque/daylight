import { useLayoutEffect, useRef, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import { Button, Input } from '../../ui/Controls';
import { dismissDialog } from '../../ui/dismissDialog';
import { DialogPanel } from '../../ui/Panel';
import { isCalendarColor } from './settings';

interface CalendarColorProps {
  label: string;
  color: string;
  onChange: (color: string) => void;
}

export function CalendarColor(props: CalendarColorProps) {
  const [open, setOpen] = useState(false);
  return <>
    <Button variant="quiet" shape="circle" aria-label={props.label} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <span className="calendar-color-dot" style={{ backgroundColor: props.color }} />
    </Button>
    {open && <ColorDialog {...props} onClose={() => setOpen(false)} />}
  </>;
}

function ColorDialog({ label, color, onChange, onClose }: CalendarColorProps & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Keep pointer moves local so the wall only renders the committed color.
  const [draft, setDraft] = useState(color);
  const hex = draft.startsWith('#') ? draft : '#' + draft;
  const valid = isCalendarColor(hex);

  useLayoutEffect(() => { dialog.current?.showModal(); }, []);

  return <DialogPanel ref={dialog} className="calendar-color-dialog" aria-label={label} onClose={onClose}>
    <strong>{label}</strong>
    <HexColorPicker color={valid ? hex : color} onChange={setDraft} />
    <div className="calendar-color-actions">
      <span className="calendar-color-dot" style={{ backgroundColor: valid ? hex : color }} />
      <Input aria-label="Hex color" value={draft} aria-invalid={!valid} maxLength={7}
        onChange={event => setDraft(event.currentTarget.value)} />
      <Button variant="quiet" onClick={() => dismissDialog(dialog.current)}>Cancel</Button>
      <Button variant="primary" disabled={!valid} onClick={() => {
        if (hex.toLowerCase() !== color.toLowerCase()) onChange(hex.toLowerCase());
        dismissDialog(dialog.current);
      }}>Done</Button>
    </div>
  </DialogPanel>;
}
