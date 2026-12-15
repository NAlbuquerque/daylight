import { GripVertical } from 'lucide-react';
import { useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from 'react';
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
  const drag = useRef<{ pointer: number; offsetX: number; offsetY: number } | null>(null);
  const [position, setPosition] = useState({ x: 1, y: 0 });

  function moveTo(left: number, top: number) {
    const element = palette.current;
    const bounds = element?.parentElement?.getBoundingClientRect();
    if (!element || !bounds) return;
    const { width } = element.getBoundingClientRect();
    setPosition((current) => ({
      x: positionWithin(left - bounds.left, bounds.width - width, current.x),
      y: Math.max(0, top - bounds.top),
    }));
  }

  return (
    <div className="letter-board-editor">
      <form ref={palette} className="letter-board-palette ui-panel" data-surface="overlay"
        aria-label="Edit Letter Board" onSubmit={onSubmit}
        style={{ '--palette-x': `${position.x * 100}%`, '--palette-y': `${position.y}px` } as CSSProperties}>
        <div className="letter-board-toolbar">
          <Button shape="circle" variant="quiet" className="letter-board-palette-handle" aria-label="Move editing palette"
            title="Move editing palette" aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0 || drag.current) return;
              const rect = palette.current?.getBoundingClientRect();
              if (!rect) return;
              drag.current = { pointer: event.pointerId, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const gesture = drag.current;
              if (gesture?.pointer === event.pointerId) moveTo(event.clientX - gesture.offsetX, event.clientY - gesture.offsetY);
            }}
            onLostPointerCapture={(event) => {
              if (drag.current?.pointer === event.pointerId) drag.current = null;
            }}
            onKeyDown={(event) => {
              const step = arrowSteps[event.key];
              const rect = palette.current?.getBoundingClientRect();
              if (!step || !rect) return;
              event.preventDefault();
              moveTo(rect.left + step[0], rect.top + step[1]);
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
