import { ChevronUp, Group, Speaker } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import { Button, Input, Select } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { GroupVolume } from './GroupVolume';
import type { SonosControls, SonosRoomControls, SonosSystem } from './types';

const tabs = ['Speakers', 'Groups'] as const;

export function SonosRooms({ roomControls, current, names, pending, error, send }: {
  roomControls: SonosRoomControls;
  current?: SonosSystem;
  names?: string[];
} & Pick<SonosControls, 'pending' | 'error' | 'send'>) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<(typeof tabs)[number]>('Speakers');
  const [draft, setDraft] = useState<{ group: string; base: string[]; selected: string[] }>();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const active = useWallPageActive();
  const system = current ?? roomControls.system;
  const visible = !!system && open && active;
  const { setVolumesVisible } = roomControls;
  const group = current?.groups.find(({ id }) => id === current.selected);
  const selected = group ?? system?.groups.find(({ id }) => id === system.selected);
  const rooms = [...(system?.rooms ?? [])].sort((left, right) => left.name.localeCompare(right.name));
  const label = names?.join(' · ') || rooms.filter(({ id }) => selected?.members.includes(id)).map(({ name }) => name).join(' · ') || 'Speakers';
  const matches = !!draft && group?.id === draft.group && group.members.length === draft.base.length
    && group.members.every((id) => draft.base.includes(id));
  const dirty = !!draft && (draft.selected.length !== draft.base.length || draft.selected.some((id) => !draft.base.includes(id)));

  function close() {
    setOpen(false);
    setDraft(undefined);
    setTab('Speakers');
  }

  useEffect(() => {
    if (!active) close();
  }, [active]);

  useEffect(() => {
    if (!visible) return;
    setVolumesVisible?.(true);
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) close();
    }
    document.addEventListener('pointerdown', dismiss);
    return () => {
      setVolumesVisible?.(false);
      document.removeEventListener('pointerdown', dismiss);
    };
  }, [setVolumesVisible, visible]);

  return (
    <div ref={root} className="sonos-speakers" onKeyDown={(event) => {
      if (!visible || event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
      trigger.current?.focus();
    }} onBlur={(event) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
    }}>
      <Button ref={trigger} className="sonos-speaker-pill" aria-label={`Speaker controls for ${label}`}
        title={label} aria-expanded={visible} aria-controls={id} disabled={!system}
        onClick={() => visible ? close() : setOpen(true)}>
        <Speaker size={18} aria-hidden="true" />
        <span>{label}</span>
        <ChevronUp size={18} className="sonos-speaker-expand" aria-hidden="true" />
      </Button>
      <Panel id={id} className="sonos-room-panel" hidden={!visible}>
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
          {visible && tab === name && <>
            {name === 'Groups' && <>
              <label className="sonos-group-picker">
                Playing on
                <Select disabled={pending || !!draft} value={selected?.id ?? ''}
                  onChange={(event) => roomControls.selectRoom(event.currentTarget.value)}>
                  <option value="" disabled>Select a speaker group</option>
                  {system.groups.map(({ id, members }) => (
                    <option key={id} value={id}>{rooms.filter((room) => members.includes(room.id)).map(({ name }) => name).join(' + ')}</option>
                  ))}
                </Select>
              </label>
              {group && !draft && <Button variant="soft" disabled={pending} onClick={() => setDraft({ group: group.id, base: group.members, selected: group.members })}>
                <Group size={19} aria-hidden="true" /> Group rooms
              </Button>}
              {draft && !matches && <p role="status">The group changed. Cancel and reopen Group rooms to edit the current group.</p>}
            </>}
            {(name === 'Speakers' || draft) && <fieldset className="sonos-room-list" disabled={pending}>
              <legend>{name === 'Speakers' ? 'Room volume' : 'Rooms to play together'}</legend>
              {name === 'Groups' && draft && rooms.length > 2 && <label className="sonos-room-all">
                <Input type="checkbox" checked={rooms.every(({ id }) => draft.selected.includes(id))}
                  onChange={(event) => setDraft({ ...draft, selected: event.currentTarget.checked ? rooms.map(({ id }) => id) : [] })} />
                All speakers
              </label>}
              {(name === 'Speakers' ? rooms.filter(({ id }) => selected?.members.includes(id)) : rooms).map((room) => (
                <div key={room.id} className="sonos-room-row">
                  {name === 'Groups' && draft ? <label>
                    <Input type="checkbox" checked={draft.selected.includes(room.id)} onChange={(event) => setDraft({ ...draft,
                      selected: event.currentTarget.checked ? [...draft.selected, room.id] : draft.selected.filter((id) => id !== room.id) })} />
                    {room.name}
                  </label> : <span><Speaker size={18} aria-hidden="true" /> {room.name}</span>}
                  {room.volume === undefined ? <small>Volume unavailable</small>
                    : <GroupVolume volume={room.volume} room={room} pending={pending} send={send} />}
                </div>
              ))}
            </fieldset>}
            {name === 'Groups' && draft && <div className="sonos-room-actions">
              <Button variant="quiet" disabled={pending} onClick={() => setDraft(undefined)}>Cancel</Button>
              <Button variant="primary" disabled={pending || !matches || !dirty || !draft.selected.length} onClick={async () => {
                if (await roomControls.applyRooms(draft.group, draft.base, draft.selected)) setDraft(undefined);
              }}>Apply</Button>
            </div>}
          </>}
        </section>)}
        {error && <p role="alert">{error}</p>}
      </Panel>
    </div>
  );
}
