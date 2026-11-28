import type { ComponentProps } from 'react';
import type { ModuleSize } from '../domain/dashboard';

export function ModuleGrid(props: ComponentProps<'div'>) {
  return <div {...props} className="dashboard-grid" />;
}

export function ModuleSlot({ size, ...props }: ComponentProps<'div'> & { size: ModuleSize }) {
  return <div {...props} className={`module-shell size-${size}`} />;
}
