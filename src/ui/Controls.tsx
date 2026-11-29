import { ChevronDown } from 'lucide-react';
import type { ComponentProps } from 'react';

type ButtonVariant = 'secondary' | 'primary' | 'quiet' | 'soft';

export function Button({ variant = 'secondary', className = '', type = 'button', ...props }: ComponentProps<'button'> & {
  variant?: ButtonVariant;
}) {
  return <button {...props} type={type} data-variant={variant} className={`ui-button ${className}`} />;
}

export function Select({ className = '', ...props }: ComponentProps<'select'>) {
  return (
    <span className="ui-select">
      <select {...props} className={`ui-field ${className}`} />
      <ChevronDown className="ui-select-icon" size={16} aria-hidden="true" />
    </span>
  );
}

export function Input({ className = '', ...props }: ComponentProps<'input'>) {
  return <input {...props} className={`ui-field ${className}`} />;
}

export function Textarea({ className = '', ...props }: ComponentProps<'textarea'>) {
  return <textarea {...props} className={`ui-field ${className}`} />;
}
