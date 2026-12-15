import { Skeleton } from '../../ui/Skeleton';
import { ChevronDown, GripVertical, Speaker } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import { Button, Select } from '../../ui/Controls';
import { GroupVolume } from './GroupVolume';
import { SpeakerIcon } from './SpeakerIcon';
import type { SonosControls, SonosRoom, SonosRoomControls, SonosRoomGroup, SonosSystem } from './types';

const tabs = ['Speakers', 'Groups'] as const;

type GroupDraft = { group: string; base: string[]; selected: string[] };
type Drag = { room: SonosRoom; pointer: number; x: number; y: number; moved: boolean };

export function SonosRooms({ roomControls, current, roomCount, pending, error, send, player, children }: {
  roomControls?: SonosRoomControls;
  current?: SonosSystem;
  roomCount?: number;
  player: ReactNode;
  children?: ReactNode;
} & Pick<SonosControls, 'pending' | 'error' | 'send'>) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<(typeof tabs)[number]>('Speakers');
  const [draft, setDraft] = useState<GroupDraft>();
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const active = useWallPageActive();
  const system = current ?? roomControls?.system;
  const visible = !!system && open && active;
  const volumesVisible = visible && tab === 'Speakers';
  const setVolumesVisible = roomControls?.setVolumesVisible;
  const group = current?.groups.find(({ id }) => id === current.selected);
  const selected = group ?? system?.groups.find(({ id }) => id === system.selected);
  const rooms = [...(system?.rooms ?? [])].sort((left, right) => left.name.localeCompare(right.name));
  const count = group?.members.length ?? roomCount ?? selected?.members.length ?? 0;
  const matches = !draft || (group?.id === draft.group && group.members.length === draft.base.length
    && group.members.every((id) => draft.base.includes(id)));
  const dirty = !!draft && (draft.selected.length !== draft.base.length || draft.selected.some((id) => !draft.base.includes(id)));

  function openTray() {
    setDraft(undefined);
    setTab('Speakers');
    setOpen(true);
  }

  useEffect(() => {
    if (!active) setOpen(false);
  }, [active]);

  useEffect(() => {
    if (!volumesVisible) return;
    setVolumesVisible?.(true);
    return () => setVolumesVisible?.(false);
  }, [setVolumesVisible, volumesVisible]);

  return (
    <div onKeyDown={(event) => {
      if (!visible || event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }}>
      <div className="sonos-player-console">
        {player}
        <div className="sonos-player-controls">
          {roomControls && <Button ref={trigger} className="sonos-speaker-pill"
            aria-label={count > 0 ? `Speakers, ${count} in the playback group` : undefined}
            aria-expanded={visible} aria-controls={id} disabled={!system}
            onClick={() => visible ? setOpen(false) : openTray()}>
            <Speaker size={18} aria-hidden="true" />
            <span>Speakers</span>
            {count > 0 && <span className="sonos-speaker-count" aria-hidden="true">{count}</span>}
            <ChevronDown size={18} className="sonos-speaker-expand" aria-hidden="true" />
          </Button>}
          {children}
        </div>
      </div>
      {roomControls && <div id={id} className="sonos-room-tray" data-open={visible} inert={!visible}>
        <div className="sonos-room-tray-inset">
          <section className="sonos-room-panel" aria-label="Speaker tray">
            <div className="sonos-room-tabs" role="tablist" aria-label="Speaker controls" onKeyDown={(event) => {
              let next: (typeof tabs)[number];
              switch (event.key) {
                case 'ArrowLeft':
                case 'ArrowRight': next = tab === 'Speakers' ? 'Groups' : 'Speakers'; break;
                case 'Home': next = 'Speakers'; break;
                case 'End': next = 'Groups'; break;
                default: return;
              }
              event.preventDefault();
              setTab(next);
              document.getElementById(`${id}-tab-${next}`)?.focus();
            }}>
              {tabs.map((name) => <Button key={name} variant={tab === name ? 'primary' : 'quiet'}
                id={`${id}-tab-${name}`} role="tab" aria-selected={tab === name} aria-controls={`${id}-panel-${name}`}
                tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)}>{name}</Button>)}
            </div>
            {tabs.map((name) => <section key={name} id={`${id}-panel-${name}`} role="tabpanel" aria-labelledby={`${id}-tab-${name}`}
              hidden={tab !== name} tabIndex={0}>
              {name === 'Speakers' ? <ul className="sonos-speaker-shelf" aria-label="Room volumes">
                {rooms.map((room) => <li key={room.id} className="sonos-speaker-slot">
                  <SpeakerIcon model={room.model} />
                  <div className="sonos-speaker-details">
                    <strong>{room.name}</strong>
                    {room.model && <small>{room.model}</small>}
                  </div>
                  {room.volume === undefined ? (
                    <small className="sonos-room-volume-placeholder">
                      {current && roomControls.volumesReady === false ? <Skeleton label="Loading volume" rows={1} /> : 'Volume unavailable'}
                    </small>
                  ) : <GroupVolume volume={room.volume} room={room} pending={pending || !current} send={send} />}
                </li>)}
              </ul> : system && <>
                <label className="sonos-group-picker">
                  Playback group
                  <Select disabled={pending || dirty} value={selected?.id ?? ''}
                    onChange={(event) => { setDraft(undefined); roomControls.selectRoom(event.currentTarget.value); }}>
                    <option value="" disabled>Select a speaker group</option>
                    {system.groups.map(({ id, members }) => (
                      <option key={id} value={id}>{rooms.filter((room) => members.includes(room.id)).map(({ name }) => name).join(' + ')}</option>
                    ))}
                  </Select>
                </label>
                {group && tab === 'Groups' && <GroupEditor rooms={rooms} group={group} draft={draft} setDraft={setDraft}
                  disabled={pending || !matches} applyRooms={roomControls.applyRooms} dirty={dirty} />}
                {draft && !matches && <div className="sonos-room-actions">
                  <p role="status">The group changed. Reset your edits to continue.</p>
                  <Button variant="quiet" disabled={pending} onClick={() => setDraft(undefined)}>Reset edits</Button>
                </div>}
              </>}
            </section>)}
            {error && <p role="alert">{error}</p>}
          </section>
        </div>
      </div>}
    </div>
  );
}

function GroupEditor({ rooms, group, draft, setDraft, disabled, applyRooms, dirty }: {
  rooms: SonosRoom[];
  group: SonosRoomGroup;
  draft?: GroupDraft;
  setDraft: (draft?: GroupDraft) => void;
  disabled: boolean;
  applyRooms: SonosRoomControls['applyRooms'];
  dirty: boolean;
}) {
  const editor = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const focusRoom = useRef<string>(null);
  const [preview, setPreview] = useState<{ room: SonosRoom; x: number; y: number; destination?: string }>();
  const selected = draft?.selected ?? group.members;

  useLayoutEffect(() => {
    if (!focusRoom.current) return;
    Array.from(editor.current?.querySelectorAll<HTMLButtonElement>('[data-room-id]') ?? [])
      .find((button) => button.dataset.roomId === focusRoom.current)?.focus({ preventScroll: true });
    focusRoom.current = null;
  }, [selected]);

  function moveRoom(room: SonosRoom, join: boolean) {
    if (disabled || selected.includes(room.id) === join) return;
    focusRoom.current = room.id;
    setDraft({
      group: draft?.group ?? group.id,
      base: draft?.base ?? group.members,
      selected: join ? [...selected, room.id] : selected.filter((id) => id !== room.id),
    });
  }

  function destinationAt(x: number, y: number) {
    const zone = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-group-zone]');
    return zone && editor.current?.contains(zone) ? zone.dataset.groupZone : undefined;
  }

  function finishDrag(event: PointerEvent<HTMLButtonElement>, apply: boolean) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    drag.current = null;
    setPreview(undefined);
    if (!active.moved || !apply) return;
    suppressClick.current = true;
    const destination = destinationAt(event.clientX, event.clientY);
    if (destination) moveRoom(active.room, destination === 'together');
  }

  return <div className="sonos-group-editor" ref={editor}>
    <p>Drag or tap a speaker to move it between groups.</p>
    <div className="sonos-group-zones">
      {(['together', 'other'] as const).map((zone) => {
        const together = zone === 'together';
        const zonedRooms = rooms.filter(({ id }) => selected.includes(id) === together);
        return <section key={zone} aria-label={together ? 'Play together' : 'Other speakers'} className="sonos-group-zone"
          data-group-zone={zone} data-drop-target={preview?.destination === zone && selected.includes(preview.room.id) !== together}>
          <h3>{together ? 'Play together' : 'Other speakers'}</h3>
          {zonedRooms.length === 0 && <p>{together ? 'Move a speaker here to play.' : 'All speakers are in this group.'}</p>}
          <div className="sonos-group-speakers">
            {zonedRooms.map((room) => <Button key={room.id} variant="soft" className="sonos-group-speaker"
              data-room-id={room.id} data-dragging={preview?.room.id === room.id} disabled={disabled}
              aria-label={together ? `Remove ${room.name} from the group` : `Add ${room.name} to the group`}
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0 || drag.current) return;
                suppressClick.current = false;
                drag.current = { room, pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                const active = drag.current;
                if (!active || active.pointer !== event.pointerId) return;
                const { clientX: x, clientY: y } = event;
                if (!active.moved && Math.hypot(x - active.x, y - active.y) < 7) return;
                active.moved = true;
                setPreview({ room, x, y, destination: destinationAt(x, y) });
              }}
              onPointerUp={(event) => finishDrag(event, true)}
              onPointerCancel={(event) => finishDrag(event, false)}
              onLostPointerCapture={(event) => finishDrag(event, false)}
              onClick={(event) => {
                if (!suppressClick.current || event.detail === 0) moveRoom(room, !together);
                suppressClick.current = false;
              }}>
              <GripVertical size={16} aria-hidden="true" />
              <SpeakerIcon model={room.model} />
              <span>{room.name}</span>
            </Button>)}
          </div>
        </section>;
      })}
    </div>
    {preview && <div className="sonos-speaker-drag-preview" aria-hidden="true" style={{ left: preview.x, top: preview.y }}>
      <SpeakerIcon model={preview.room.model} /><span>{preview.room.name}</span>
    </div>}
    {dirty && <div className="sonos-room-actions">
      <Button variant="quiet" onClick={() => setDraft(undefined)}>Cancel</Button>
      <Button variant="primary" disabled={disabled || !selected.length} onClick={async () => {
        if (draft && await applyRooms(draft.group, draft.base, draft.selected)) setDraft(undefined);
      }}>Apply</Button>
    </div>}
  </div>;
}
