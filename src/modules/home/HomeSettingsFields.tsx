import { Skeleton } from '../../ui/Skeleton';
import { Input, Select } from '../../ui/Controls';
import { homeStatus } from './presentation';
import { defaultHomeSettings, type HomeSettings } from './settings';
import type { HomeSnapshot } from './types';

export function HomeSettingsFields({ snapshot, value, onChange }: {
  snapshot?: HomeSnapshot;
  value?: HomeSettings;
  onChange: (value: HomeSettings) => void;
}) {
  if (!snapshot) return <Skeleton label="Loading devices" />;
  if (snapshot.status !== 'ready') return <p role="status">{homeStatus(snapshot)}</p>;

  const { readings, lights } = snapshot;
  const selected = value ?? defaultHomeSettings(readings, lights);
  const missingLights = selected.lightIds.filter((id) => !lights.some((light) => light.id === id));
  const choices = [...lights, ...missingLights.map((id) => ({ id, name: id, room: 'Unavailable' }))];
  if (!choices.length && !readings.length && !selected.readingId) return <p>{homeStatus(snapshot)}</p>;

  return <div className="home-settings-fields">
    <label>Dashboard climate reading
      <Select value={selected.readingId} onChange={(event) => onChange({ ...selected, readingId: event.target.value })}>
        <option value="">None</option>
        {readings.map(({ id, name, room }) => <option key={id} value={id}>{name}{room ? ` · ${room}` : ''}</option>)}
        {selected.readingId && !readings.some(({ id }) => id === selected.readingId) &&
          <option value={selected.readingId}>{selected.readingId} · Unavailable</option>}
      </Select>
    </label>
    {selected.readingId.startsWith('climate.') && <label className="home-settings-history">
      <Input type="checkbox" checked={selected.showThermostatHistory !== false} onChange={(event) =>
        onChange({ ...selected, showThermostatHistory: event.currentTarget.checked })} />
      Show eight-hour temperature graph
    </label>}
    {!!choices.length && <fieldset>
      <legend>Dashboard lights</legend>
      <p>Select multiple lights to control them together.</p>
      {choices.map(({ id, name, room }) => <label key={id}>
        <Input type="checkbox" checked={selected.lightIds.includes(id)} onChange={(event) =>
          onChange({ ...selected, lightIds: event.target.checked ? [...selected.lightIds, id] : selected.lightIds.filter((light) => light !== id) })} />
        <span>{name}{room && <small>{room}</small>}</span>
      </label>)}
    </fieldset>}
  </div>;
}
