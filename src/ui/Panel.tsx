import { dismissDialog } from './dismissDialog';
import type { ComponentProps, HTMLAttributes } from 'react';

type Surface = 'card' | 'sheet' | 'frame' | 'overlay';

export function Panel({ as: Tag = 'div', surface = 'card', className = '', ...props }: HTMLAttributes<HTMLElement> & {
  as?: 'div' | 'section' | 'article' | 'details';
  surface?: Surface;
}) {
  return <Tag {...props} data-surface={surface} className={`ui-panel ${className}`} />;
}

export function DialogPanel({ className = '', onCancel, onSubmit, ...props }: ComponentProps<'dialog'>) {
  return <dialog {...props} data-surface="sheet" className={`ui-panel ${className}`}
    onCancel={event => {
      if (event.target !== event.currentTarget) return;
      onCancel?.(event);
      if (event.defaultPrevented || !event.cancelable) return;
      event.preventDefault();
      dismissDialog(event.currentTarget);
    }}
    onSubmit={event => {
      onSubmit?.(event);
      const form = event.target;
      if (event.defaultPrevented || !(form instanceof HTMLFormElement)
        || form.method !== 'dialog' || form.closest('dialog') !== event.currentTarget) return;
      event.preventDefault();
      dismissDialog(event.currentTarget);
    }} />;
}
