import { Skeleton } from '../../ui/Skeleton';
import { Video } from 'lucide-react';
import { useState } from 'react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { LightControl, ReadingRow } from './HomeDevices';
import { HomeSummary } from './HomeSummary';
import { homeStatus } from './presentation';
import type { HomeSettings } from './settings';
import type { HomeControls, HomeLight, HomeReading, HomeSnapshot, ThermostatHistory } from './types';
import './home.css';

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

export function HomeApp({ snapshot, settings, thermostatHistory, controls, preferences, onOpenCamera }: {
  snapshot?: HomeSnapshot;
  settings?: HomeSettings;
  thermostatHistory?: ThermostatHistory | null;
  controls: HomeControls;
  onOpenCamera?: () => void;
  preferences: RegionalPreferences;
}) {
  const [byRoom, setByRoom] = useState(true);
  const ready = snapshot?.status === 'ready' ? snapshot : undefined;
  const groups = groupDevices(ready ? [...ready.readings, ...ready.lights] : [], byRoom);
  const hasDashboardDevices = settings ? !!settings.readingId || settings.lightIds.length > 0 : groups.size > 0;
  return <section className="indoor-home-app">
    <header>
      <h1>Indoor climate &amp; lights</h1>
      {groups.size > 0 && <div className="home-app-grouping" role="group" aria-label="Group devices by">
        <Button variant="quiet" aria-pressed={byRoom} onClick={() => setByRoom(true)}>Room</Button>
        <Button variant="quiet" aria-pressed={!byRoom} onClick={() => setByRoom(false)}>Type</Button>
      </div>}
    </header>
    {onOpenCamera && <Button className="home-front-door" variant="soft" onClick={onOpenCamera}>
      <Video size={20} aria-hidden="true" /> Front-door camera
    </Button>}
    {controls.error && <p role="alert">{controls.error}</p>}
    {ready && hasDashboardDevices && <Panel as="section" className="home-app-overview" aria-labelledby="home-dashboard-devices">
      <h2 id="home-dashboard-devices">Dashboard devices</h2>
      <HomeSummary snapshot={ready} settings={settings} thermostatHistory={thermostatHistory} controls={controls} preferences={preferences} />
    </Panel>}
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
    </div> : !snapshot ? <Skeleton label="Loading devices" /> : !onOpenCamera || snapshot?.status === 'offline' ? <p role="status">{homeStatus(snapshot)}</p> : null}
  </section>;
}
