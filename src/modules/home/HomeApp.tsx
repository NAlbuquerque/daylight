import { useState } from 'react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { LightControl, ReadingRow } from './HomeDevices';
import { homeStatus } from './presentation';
import type { HomeControls, HomeLight, HomeReading, HomeSnapshot } from './types';

type Device = HomeReading | HomeLight;

function groupDevices(devices: Device[], byRoom: boolean) {
  const groups = new Map<string, Device[]>();
  for (const device of devices) {
    const group = byRoom ? device.room ?? 'Unassigned'
      : 'kind' in device ? device.kind === 'thermostat' ? 'Thermostats' : 'Climate sensors' : 'Lights';
    const existing = groups.get(group);
    if (existing) existing.push(device);
    else groups.set(group, [device]);
  }
  return groups;
}

export function HomeApp({ snapshot, controls, preferences, onOpenCamera }: {
  snapshot?: HomeSnapshot;
  controls: HomeControls;
  onOpenCamera?: () => void;
  preferences: RegionalPreferences;
}) {
  const [byRoom, setByRoom] = useState(true);
  const groups = groupDevices(snapshot?.status === 'ready' ? [...snapshot.readings, ...snapshot.lights] : [], byRoom);
  return <section className="indoor-home-app">
    <header>
      <h1>Indoor climate &amp; lights</h1>
      {groups.size > 0 && <div className="home-app-grouping" role="group" aria-label="Group devices by">
        <Button variant="quiet" aria-pressed={byRoom} onClick={() => setByRoom(true)}>Room</Button>
        <Button variant="quiet" aria-pressed={!byRoom} onClick={() => setByRoom(false)}>Type</Button>
      </div>}
    </header>
    {onOpenCamera && <Button className="home-front-door" variant="soft" onClick={onOpenCamera}>Front-door camera</Button>}
    {controls.error && <p role="alert">{controls.error}</p>}
    {groups.size > 0 ? <div className="home-app-grid">
      {Array.from(groups, ([group, devices]) => (
        <Panel as="section" className="home-device-panel" key={group}>
          <h2>{group}</h2>
          <ul>{devices.map((device) => 'kind' in device
            ? <ReadingRow key={device.id} reading={device} preferences={preferences} />
            : <li className="home-device-row" key={device.id}>
              <span>{device.name}</span><LightControl lights={[device]} name={device.name} controls={controls} />
            </li>)}</ul>
        </Panel>
      ))}
    </div> : !onOpenCamera || snapshot?.status === 'offline' ? <p role="status">{homeStatus(snapshot)}</p> : null}
  </section>;
}
