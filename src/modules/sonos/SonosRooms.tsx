import { Skeleton } from '../../ui/Skeleton';
import { Check, ChevronDown, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import { Button, Select } from '../../ui/Controls';
import { GroupVolume } from './GroupVolume';
import { SpeakerBadge, SpeakerIcon } from './SpeakerIcon';
import type { SonosControls, SonosRoomControls, SonosSystem } from './types';

type GroupDraft = { group: string; base: string[]; selected: string[] };

export function SonosRooms({ roomControls, current, roomCount, pending, error, send, player, children }: {
  roomControls?: SonosRoomControls;
  current?: SonosSystem;
  roomCount?: number;
  player: ReactNode;
  children?: ReactNode;
} & Pick<SonosControls, 'pending' | 'error' | 'send'>) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<GroupDraft>();
  const playerArea = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const active = useWallPageActive();
  const system = current ?? roomControls?.system;
  const visible = !!system && open && active;
  const setVolumesVisible = roomControls?.setVolumesVisible;
  const group = current?.groups.find(({ id }) => id === current.selected);
  const selected = group ?? system?.groups.find(({ id }) => id === system.selected);
  const rooms = [...(system?.rooms ?? [])].sort((left, right) => left.name.localeCompare(right.name));
  const count = group?.members.length ?? roomCount ?? selected?.members.length ?? 0;
  const checked = draft?.selected ?? selected?.members ?? [];
  const matches = !draft || (group?.id === draft.group && group.members.length === draft.base.length
    && group.members.every((id) => draft.base.includes(id))
    && draft.selected.every((id) => rooms.some((room) => room.id === id)));
  const disabled = pending || !group || !matches;
  const allChecked = rooms.length > 0 && rooms.every(({ id }) => checked.includes(id));

  function edit(members: string[]) {
    if (disabled || !group) return;
    const unchanged = members.length === group.members.length && members.every((id) => group.members.includes(id));
    setDraft(unchanged ? undefined : { group: group.id, base: group.members, selected: members });
  }

  function openTray() {
    setDraft(undefined);
    setOpen(true);
  }

  function closeTray() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!active) setOpen(false);
  }, [active]);

  useEffect(() => {
    if (!visible) return;
    setVolumesVisible?.(true);
    return () => setVolumesVisible?.(false);
  }, [setVolumesVisible, visible]);

  useEffect(() => {
    if (!visible) return;
    const dismiss = (event: Event) => {
      if (!playerArea.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss);
    };
  }, [visible]);

  return (
    <div ref={playerArea} onKeyDown={(event) => {
      if (!visible || event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeTray();
    }}>
      <div className="sonos-player-console" data-wall-bleed="top">
        {player}
        <div className="sonos-player-controls">
          {roomControls && <Button ref={trigger} className="sonos-speaker-pill"
            aria-label={count > 0 ? `Speakers, ${count} in the playback group` : undefined}
            aria-expanded={visible} aria-controls={id} disabled={!system}
            onClick={() => visible ? setOpen(false) : openTray()}>
            <SpeakerBadge count={count} />
            <span>Speakers</span>
            <ChevronDown size={18} className="sonos-speaker-expand" aria-hidden="true" />
          </Button>}
          {children}
        </div>
      </div>
      {roomControls && <div id={id} className="sonos-room-tray" data-open={visible} inert={!visible}>
        <section className="sonos-room-panel" aria-label="Speaker tray">
          <div className="sonos-room-toolbar">
            {system && system.groups.length > 1 && <label className="sonos-group-picker">
              Playback group
              <Select disabled={pending || !!draft} value={selected?.id ?? ''}
                onChange={(event) => roomControls.selectRoom(event.currentTarget.value)}>
                <option value="" disabled>Select a speaker group</option>
                {system.groups.map(({ id, members }) => (
                  <option key={id} value={id}>{rooms.filter((room) => members.includes(room.id)).map(({ name }) => name).join(', ')}</option>
                ))}
              </Select>
            </label>}
            <Button variant="soft" disabled={disabled || allChecked} onClick={() => edit(rooms.map(({ id }) => id))}>
              All speakers
            </Button>
            <div className="sonos-room-actions">
              {draft && <>
                <Button variant="quiet" disabled={pending} onClick={() => setDraft(undefined)}>
                  {matches ? 'Cancel' : 'Reset edits'}
                </Button>
                <Button variant="primary" disabled={disabled || !checked.length} onClick={async () => {
                  if (await roomControls.applyRooms(draft.group, draft.base, draft.selected)) setDraft(undefined);
                }}>Apply</Button>
              </>}
              <Button variant="quiet" shape="circle" aria-label="Close speaker tray" onClick={closeTray}>
                <X size={22} aria-hidden="true" />
              </Button>
            </div>
          </div>
          <ul className="sonos-speaker-shelf" aria-label="Playback speakers">
            {rooms.map((room) => {
              const included = checked.includes(room.id);
              return <li key={room.id} className="sonos-speaker-slot">
                <label className="sonos-speaker-choice">
                  <SpeakerIcon model={room.model} />
                  <span className="sonos-speaker-details">
                    <strong>{room.name}</strong>
                    {room.model && room.model !== room.name && <small>{room.model}</small>}
                  </span>
                  <span className="sonos-room-check">
                    <input type="checkbox" aria-label={room.name} checked={included} disabled={disabled}
                      onChange={() => edit(included ? checked.filter((id) => id !== room.id) : [...checked, room.id])} />
                    <Check size={18} strokeWidth={3} aria-hidden="true" />
                  </span>
                </label>
                {room.volume === undefined ? (
                  <small className="sonos-room-volume-placeholder">
                    {current && roomControls.volumesReady === false ? <Skeleton label="Loading volume" rows={1} /> : 'Volume unavailable'}
                  </small>
                ) : <GroupVolume volume={room.volume} room={room} pending={pending || !current} send={send} />}
              </li>;
            })}
          </ul>
          {!matches && <p role="status">The group changed. Reset your edits to continue.</p>}
          {matches && draft && !checked.length && <p role="status">Select at least one speaker.</p>}
          {error && <p role="alert">{error}</p>}
        </section>
      </div>}
    </div>
  );
}
