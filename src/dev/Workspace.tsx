import { GripVertical, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from '../ui/Controls';
import './workspace.css';

const defaultRailWidth = 304;
const minRailWidth = 220;
const maxRailWidth = 520;
const railStep = 16;

export function Workspace({ children, controls }: { children: ReactNode; controls: ReactNode }) {
  const railDrag = useRef<{ pointerId: number; x: number; width: number } | null>(null);
  const [railOpen, setRailOpen] = useState(() => window.innerWidth >= 600);
  const [railWidth, setRailWidth] = useState(defaultRailWidth);
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
  const [resizing, setResizing] = useState(false);
  const railMax = Math.min(maxRailWidth, Math.floor(viewportWidth * 0.65));
  const railMin = Math.min(minRailWidth, railMax);
  const visibleRailWidth = Math.min(railMax, Math.max(railMin, railWidth));

  useEffect(() => {
    const resize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  function resizeRail(width: number) {
    setRailWidth(Math.min(railMax, Math.max(railMin, width)));
  }

  function resizeRailWithKeyboard(event: KeyboardEvent) {
    switch (event.key) {
      case 'ArrowLeft': resizeRail(visibleRailWidth + railStep); break;
      case 'ArrowRight': resizeRail(visibleRailWidth - railStep); break;
      case 'Home': resizeRail(railMin); break;
      case 'End': resizeRail(railMax); break;
      default: return;
    }
    event.preventDefault();
  }

  return (
    <main className="dev-workspace" data-resizing={resizing}>
      <div className="dev-stage">{children}</div>
      {railOpen && (
        <div className="dev-divider" role="separator" aria-label="Resize controls" aria-orientation="vertical"
          aria-controls="dev-controls" aria-valuemin={railMin} aria-valuemax={railMax}
          aria-valuenow={visibleRailWidth} aria-valuetext={`${visibleRailWidth} pixels`} tabIndex={0}
          onKeyDown={resizeRailWithKeyboard}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            railDrag.current = { pointerId: event.pointerId, x: event.clientX, width: visibleRailWidth };
            setResizing(true);
          }}
          onPointerMove={(event) => {
            const drag = railDrag.current;
            if (drag?.pointerId === event.pointerId) resizeRail(drag.width + drag.x - event.clientX);
          }}
          onLostPointerCapture={(event) => {
            if (railDrag.current?.pointerId !== event.pointerId) return;
            railDrag.current = null;
            setResizing(false);
          }}>
          <GripVertical size={14} aria-hidden="true" />
        </div>
      )}
      <aside className="dev-rail" aria-label="Preview controls" data-open={railOpen}
        style={{ width: railOpen ? visibleRailWidth : undefined }}>
        <header className="dev-header">
          {railOpen && <h2>Controls</h2>}
          <Button shape="circle" variant="quiet" aria-expanded={railOpen} aria-controls="dev-controls"
            aria-label={railOpen ? 'Collapse controls' : 'Show controls'}
            title={railOpen ? 'Collapse controls' : 'Show controls'} onClick={() => setRailOpen(!railOpen)}>
            {railOpen ? <PanelRightClose size={16} aria-hidden="true" /> : <PanelRightOpen size={16} aria-hidden="true" />}
          </Button>
        </header>
        <div id="dev-controls" className="dev-tools" hidden={!railOpen}>
          {controls}
        </div>
      </aside>
    </main>
  );
}
