import type { ComponentProps } from 'react';

type ButtonVariant = 'secondary' | 'primary' | 'quiet' | 'soft';

export function Button({ variant = 'secondary', className = '', type = 'button', ...props }: ComponentProps<'button'> & {
  variant?: ButtonVariant;
}) {
  return <button {...props} type={type} data-variant={variant} className={`ui-button ${className}`} />;
}

export function Select({ className = '', ...props }: ComponentProps<'select'>) {
  return <select {...props} className={`ui-field ${className}`} />;
}

export function Input({ className = '', ...props }: ComponentProps<'input'>) {
  return <input {...props} className={`ui-field ${className}`} />;
}
