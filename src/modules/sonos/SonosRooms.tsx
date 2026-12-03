import { Group, Speaker } from 'lucide-react';
import { useState } from 'react';
import { Button, Input, Select } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { GroupVolume } from './GroupVolume';
import type { SonosControls, SonosRoomControls, SonosSystem } from './types';

export function SonosRooms({ roomControls, current, pending, send }: {
  roomControls: SonosRoomControls;
  current?: SonosSystem;
} & Pick<SonosControls, 'pending' | 'send'>) {
  const [draft, setDraft] = useState<{ group: string; base: string[]; selected: string[] }>();
  const system = current ?? roomControls.system;
  const group = current?.groups.find(({ id }) => id === current.selected);
  if (!system) return null;

  const rooms = [...system.rooms].sort((left, right) => left.name.localeCompare(right.name));
  const matches = !!draft && group?.id === draft.group && group.members.length === draft.base.length
    && group.members.every((id) => draft.base.includes(id));
  const dirty = !!draft && (draft.selected.length !== draft.base.length || draft.selected.some((id) => !draft.base.includes(id)));
  const listed = draft ? rooms : rooms.filter(({ id }) => group?.members.includes(id));

  return (
    <Panel as="section" className="sonos-room-panel" aria-labelledby="sonos-room-heading">
      <header>
        <h2 id="sonos-room-heading">Speakers</h2>
        {group && !draft && <Button variant="soft" disabled={pending} onClick={() => setDraft({ group: group.id, base: group.members, selected: group.members })}>
          <Group size={19} aria-hidden="true" /> Group rooms
        </Button>}
      </header>
      <label className="sonos-group-picker">
        Playing on
        <Select aria-label="Playing on" disabled={pending || !!draft} value={current?.selected ?? ''}
          onChange={(event) => roomControls.selectRoom(event.currentTarget.value)}>
          <option value="" disabled>Select a speaker group</option>
          {system.groups.map(({ id, members }) => (
            <option key={id} value={id}>{rooms.filter((room) => members.includes(room.id)).map(({ name }) => name).join(' + ')}</option>
          ))}
        </Select>
      </label>
      {draft && !matches && <p role="status">The group changed. Cancel and reopen Group rooms to edit the current group.</p>}
      <fieldset className="sonos-room-list" disabled={pending}>
        <legend>{draft ? 'Rooms to play together' : 'Room volume'}</legend>
        {draft && rooms.length > 2 && <label className="sonos-room-all">
          <Input type="checkbox" checked={rooms.every(({ id }) => draft.selected.includes(id))}
            onChange={(event) => setDraft({ ...draft, selected: event.currentTarget.checked ? rooms.map(({ id }) => id) : [] })} />
          All speakers
        </label>}
        {listed.map((room) => (
          <div key={room.id} className="sonos-room-row">
            {draft ? <label>
              <Input type="checkbox" checked={draft.selected.includes(room.id)} onChange={(event) => setDraft({ ...draft,
                selected: event.currentTarget.checked ? [...draft.selected, room.id] : draft.selected.filter((id) => id !== room.id) })} />
              {room.name}
            </label> : <span><Speaker size={18} aria-hidden="true" /> {room.name}</span>}
            {room.volume === undefined ? <small>Volume unavailable</small>
              : <GroupVolume volume={room.volume} room={room} pending={pending} send={send} />}
          </div>
        ))}
      </fieldset>
      {draft && <div className="sonos-room-actions">
        <Button variant="quiet" disabled={pending} onClick={() => setDraft(undefined)}>Cancel</Button>
        <Button variant="primary" disabled={pending || !matches || !dirty || !draft.selected.length} onClick={async () => {
          if (await roomControls.applyRooms(draft.group, draft.base, draft.selected)) setDraft(undefined);
        }}>Apply</Button>
      </div>}
    </Panel>
  );
}
