import { Delete } from 'lucide-react';
import { useId, useState } from 'react';
import { Button, Input } from '../ui/Controls';
import './edit-pin-field.css';

const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function EditPinField({ value, onChange, touch = false, autoFocus = false }: {
  value: string;
  onChange: (value: string) => void;
  touch?: boolean;
  autoFocus?: boolean;
}) {
  const keypadId = useId();
  const [keypadOpen, setKeypadOpen] = useState(false);

  return (
    <div className="edit-pin-field">
      <label>Edit PIN <Input type="password" inputMode="numeric" autoComplete="off" autoFocus={autoFocus}
        required value={value} onChange={(event) => onChange(event.currentTarget.value)} /></label>
      {touch && <Button variant="quiet" aria-expanded={keypadOpen} aria-controls={keypadId}
        onClick={() => setKeypadOpen((open) => !open)}>Keypad</Button>}
      {touch && <div className="edit-pin-keypad" id={keypadId} hidden={!keypadOpen} role="group" aria-label="Edit PIN keypad">
        {digits.map((digit) => <Button key={digit} onClick={() => onChange(value + digit)}>{digit}</Button>)}
        <Button variant="quiet" disabled={!value} onClick={() => onChange('')}>Clear</Button>
        <Button onClick={() => onChange(value + '0')}>0</Button>
        <Button variant="quiet" aria-label="Delete last digit" disabled={!value} onClick={() => onChange(value.slice(0, -1))}>
          <Delete size={18} aria-hidden="true" />
        </Button>
      </div>}
    </div>
  );
}
