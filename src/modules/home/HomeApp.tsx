import { Skeleton } from '../../ui/Skeleton';
import { Video, PersonStanding, ScanLine, Car, PawPrint, Play } from 'lucide-react';
import { useState } from 'react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { LightControl, ReadingRow } from './HomeDevices';
import { DeliveryPanel } from './DeliveryPanel';
import { HomeSummary } from './HomeSummary';
import { homeStatus } from './presentation';
import type { HomeSettings } from './settings';
import type { DoorControls, HomeControls, HomeLight, HomeReading, HomeSnapshot, ThermostatHistory } from './types';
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

const detectors = [
  ['person_detected', 'Person', PersonStanding], ['motion_detected', 'Motion', ScanLine],
  ['vehicle_detected', 'Vehicle', Car], ['animal_detected', 'Animal', PawPrint],
] as const;

export function HomeApp({ snapshot, settings, thermostatHistory, controls, preferences, door }: {
  snapshot?: HomeSnapshot;
  settings?: HomeSettings;
  thermostatHistory?: ThermostatHistory | null;
  controls: HomeControls;
  door?: DoorControls;
  preferences: RegionalPreferences;
}) {
  const [byRoom, setByRoom] = useState(true);
  const ready = snapshot?.status === 'ready' ? snapshot : undefined;
  const groups = groupDevices(ready ? [...ready.readings, ...ready.lights] : [], byRoom);
  const hasDashboardDevices = settings ? !!settings.readingId || settings.lightIds.length > 0 : groups.size > 0;
  const sensors = door?.status.sensors ?? {};
  const available = detectors.filter(([id]) => id in sensors);
  const online = door?.status.offline ? null : sensors.is_online;

  return <section className="indoor-home-app">
    <header>
      <h1>Home</h1>
    </header>
    {door?.open && <Panel as="section" className="door-panel">
      <div className="door-main">
        <span className="door-icon"><Video size={32} aria-hidden="true" /></span>
        <div><h2>Front door</h2>
          <span data-online={online}>{online === true ? 'Camera online' : online === false ? 'Camera offline'
            : online === null ? 'Status unavailable' : 'Doorbell camera'}</span>
        </div>
        <Button variant="primary" aria-label="Watch live front-door camera" onClick={door.open}>
          <Play size={19} fill="currentColor" aria-hidden="true" /> Watch live
        </Button>
      </div>
      {!!available.length && <ul className="door-sensors">{available.map(([id, label, Icon]) =>
        <li key={id} data-active={sensors[id] && online !== false}>
          <Icon aria-hidden="true" size={24} /><span>{label}</span>
          <strong>{sensors[id] === null || online === false ? 'Unknown' : sensors[id] ? 'Detected' : 'Clear'}</strong>
        </li>)}</ul>}
      {door.status.delivery && <DeliveryPanel delivery={door.status.delivery} preferences={preferences}
        open={door.open} collect={door.collect} failed={door.failed} offline={door.status.offline} />}
    </Panel>}
    {controls.error && <p role="alert">{controls.error}</p>}
    {ready && hasDashboardDevices && <Panel as="section" className="home-app-overview" aria-labelledby="home-dashboard-devices">
      <h2 id="home-dashboard-devices">At a glance</h2>
      <HomeSummary snapshot={ready} settings={settings} thermostatHistory={thermostatHistory} controls={controls} preferences={preferences} />
    </Panel>}
    {groups.size > 0 && <div className="home-device-heading">
      <h2>Devices</h2>
      <div className="home-app-grouping" role="group" aria-label="Group devices by">
        <Button variant="quiet" aria-pressed={byRoom} onClick={() => setByRoom(true)}>Room</Button>
        <Button variant="quiet" aria-pressed={!byRoom} onClick={() => setByRoom(false)}>Type</Button>
      </div>
    </div>}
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
    </div> : !snapshot ? <Skeleton label="Loading devices" /> : !door?.open || snapshot?.status === 'offline' ? <p role="status">{homeStatus(snapshot)}</p> : null}
  </section>;
}
