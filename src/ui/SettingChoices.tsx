import { useId, type ReactNode } from 'react';
import { Button } from './Controls';

type Choice<T> = { value: T; label: string; icon?: ReactNode; disabled?: boolean };

export function SettingChoices<T extends string | number | undefined>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
}) {
  const labelId = useId();
  return <div className="ui-setting-choices">
    <span id={labelId}>{label}</span>
    <div className="ui-setting-options" role="group" aria-labelledby={labelId}>
      {options.map((option) => <Button key={option.label} disabled={option.disabled} shape={option.icon ? 'circle' : 'pill'}
        aria-pressed={option.value === value} aria-label={option.icon ? option.label : undefined}
        title={option.icon ? option.label : undefined} onClick={() => onChange(option.value)}>
        {option.icon ? <span aria-hidden="true">{option.icon}</span> : option.label}
      </Button>)}
    </div>
  </div>;
}
