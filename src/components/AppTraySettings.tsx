import { GripVertical, PanelBottom, PanelTop } from 'lucide-react';
import { useRef, useState, type PointerEvent } from 'react';
import { SettingChoices } from '../ui/SettingChoices';
import { Button, Input } from '../ui/Controls';
import { apps, isGame, type AppTray, type WallApp } from './useAppTray';

const trayPositions = [
  { value: 'top', label: 'Top', icon: <PanelTop size={19} /> },
  { value: 'bottom', label: 'Bottom', icon: <PanelBottom size={19} /> },
] as const;

export function AppTraySettings({ tray }: { tray: AppTray }) {
  const [drag, setDrag] = useState<{ id: WallApp; pointer: number; order: WallApp[] }>();
  const list = useRef<HTMLDivElement>(null);
  const visible = (drag?.order ?? tray.order).filter(id => !isGame(id));

  function start(event: PointerEvent<HTMLButtonElement>, id: WallApp) {
    if (!event.isPrimary || event.button !== 0 || drag) return;
    list.current?.setPointerCapture(event.pointerId);
    setDrag({ id, pointer: event.pointerId, order: tray.order });
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!drag || event.pointerId !== drag.pointer) return;
    const rows = [...event.currentTarget.children];
    const from = visible.indexOf(drag.id);
    let to = from;
    rows.forEach((row, index) => {
      const rect = row.getBoundingClientRect();
      const center = rect.top + rect.height / 2;
      if (index < from && event.clientY < center) to = Math.min(to, index);
      if (index > from && event.clientY > center) to = Math.max(to, index);
    });
    if (to === from) return;
    const order = drag.order.filter(id => id !== drag.id);
    order.splice(order.indexOf(visible[to]) + Number(to > from), 0, drag.id);
    setDrag({ ...drag, order });
    rows[to].scrollIntoView?.({ block: 'nearest' });
  }

  function finish(event: PointerEvent<HTMLDivElement>, commit: boolean) {
    if (!drag || drag.pointer !== event.pointerId) return;
    if (commit) tray.setOrder(drag.order);
    setDrag(undefined);
  }

  return <div className="system-settings-rows tray-settings">
    <SettingChoices label="Position" value={tray.edge} options={trayPositions} onChange={tray.saveEdge} />
    <h4>Pinned apps</h4>
    <p>Dashboard is always pinned. Check an app to keep it in the tray. Unchecked apps appear while open. Drag a handle or focus it and press ↑ or ↓ to reorder.</p>
    <div className="tray-settings-list" ref={list} onPointerMove={move}
      onPointerUp={event => finish(event, true)} onPointerCancel={event => finish(event, false)}
      onLostPointerCapture={event => { if (event.target === event.currentTarget) finish(event, false); }}
      onKeyDown={event => {
        if (drag && event.key === 'Escape') {
          event.preventDefault();
          setDrag(undefined);
        }
      }}>
      {visible.map((id, index) => {
        const { Icon, label } = apps.find(app => app.id === id)!;
        return <div key={id} className="tray-settings-item" data-dragging={drag?.id === id}>
          <Button variant="quiet" shape="circle" data-wall-swipe="local" aria-label={'Move ' + label} aria-keyshortcuts="ArrowUp ArrowDown"
            aria-description={`Position ${index + 1} of ${visible.length}`}
            onPointerDown={event => start(event, id)} onContextMenu={event => event.preventDefault()}
            onKeyDown={event => {
              if (drag || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
              event.preventDefault();
              const handle = event.currentTarget;
              tray.moveByKey(id, event.key === 'ArrowUp' ? -1 : 1, visible);
              requestAnimationFrame(() => handle.focus());
            }}>
            <GripVertical size={22} aria-hidden="true" />
          </Button>
          <label>
            <Input type="checkbox" disabled={id === 'dashboard'} checked={tray.pins.includes(id)} onChange={() => tray.togglePin(id)} />
            <Icon size={21} aria-hidden="true" />{label}
          </label>
        </div>;
      })}
    </div>
    <p>Games, Apps, and Settings stay at the end of the tray. Changes are saved on this browser.</p>
    <Button onClick={tray.reset}>Reset to defaults</Button>
  </div>;
}
