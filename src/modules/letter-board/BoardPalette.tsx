import { GripVertical } from 'lucide-react';
import { useRef, type ComponentProps, type ReactNode } from 'react';
import { Button } from '../../ui/Controls';

const arrowSteps: Record<string, readonly [number, number] | undefined> = {
  ArrowLeft: [-24, 0],
  ArrowRight: [24, 0],
  ArrowUp: [0, -24],
  ArrowDown: [0, 24],
};

function positionWithin(distance: number, travel: number, current: number) {
  return travel > 0 ? Math.max(0, Math.min(1, distance / travel)) : current;
}

export function BoardPalette({ title, controls, children, onSubmit }: {
  title: string;
  controls: ReactNode;
  children: ReactNode;
  onSubmit: ComponentProps<'form'>['onSubmit'];
}) {
  const palette = useRef<HTMLFormElement>(null);
  const drag = useRef<{ pointer: number; originX: number; originY: number; travel: number } | null>(null);
  const horizontal = useRef(1);

  // Measure once per gesture. Moving the palette doesn't change its available width.
  function moveTo(left: number, top: number, travel: number) {
    const element = palette.current;
    if (!element) return;
    horizontal.current = positionWithin(left, travel, horizontal.current);
    element.style.setProperty('--palette-x', String(horizontal.current));
    element.style.setProperty('--palette-y', Math.max(0, top) + 'px');
  }

  return (
    <div className="letter-board-editor">
      <form ref={palette} className="letter-board-palette ui-panel" data-surface="overlay"
        aria-label="Edit Letter Board" onSubmit={onSubmit}>
        <div className="letter-board-toolbar">
          <Button shape="circle" variant="quiet" className="letter-board-palette-handle" aria-label="Move editing palette"
            title="Move editing palette" aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0 || drag.current) return;
              const rect = palette.current?.getBoundingClientRect();
              const bounds = palette.current?.parentElement?.getBoundingClientRect();
              if (!rect || !bounds) return;
              drag.current = {
                pointer: event.pointerId, travel: bounds.width - rect.width,
                originX: event.clientX - rect.left + bounds.left,
                originY: event.clientY - rect.top + bounds.top,
              };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const gesture = drag.current;
              if (gesture?.pointer === event.pointerId) moveTo(event.clientX - gesture.originX, event.clientY - gesture.originY, gesture.travel);
            }}
            onLostPointerCapture={(event) => {
              if (drag.current?.pointer === event.pointerId) drag.current = null;
            }}
            onKeyDown={(event) => {
              const step = arrowSteps[event.key];
              const rect = palette.current?.getBoundingClientRect();
              const bounds = palette.current?.parentElement?.getBoundingClientRect();
              if (!step || !rect || !bounds) return;
              event.preventDefault();
              moveTo(rect.left - bounds.left + step[0], rect.top - bounds.top + step[1], bounds.width - rect.width);
            }}>
            <GripVertical size={21} aria-hidden="true" />
          </Button>
          <strong className="letter-board-mode" role="status" title={title}>{title}</strong>
        </div>
        {children}
        <div className="letter-board-footer">{controls}</div>
      </form>
    </div>
  );
}
