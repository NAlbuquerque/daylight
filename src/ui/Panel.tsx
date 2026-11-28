import type { ComponentProps, HTMLAttributes } from 'react';

type Surface = 'card' | 'sheet' | 'frame' | 'overlay';

export function Panel({ as: Tag = 'div', surface = 'card', className = '', ...props }: HTMLAttributes<HTMLElement> & {
  as?: 'div' | 'section' | 'article' | 'details';
  surface?: Surface;
}) {
  return <Tag {...props} data-surface={surface} className={`ui-panel ${className}`} />;
}

export function DialogPanel({ className = '', ...props }: ComponentProps<'dialog'>) {
  return <dialog {...props} data-surface="sheet" className={`ui-panel ${className}`} />;
}
