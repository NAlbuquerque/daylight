import { ArrowUpRight } from 'lucide-react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { LightControl } from './HomeDevices';
import { formatReading, homeStatus, thermostatStatus } from './presentation';
import { defaultHomeSettings, type HomeSettings } from './settings';
import type { HomeControls, HomeSnapshot } from './types';
import './home.css';

export function HomeCard({ preferences, snapshot, settings, controls, onOpen }: {
  preferences: RegionalPreferences;
  snapshot?: HomeSnapshot;
  settings?: HomeSettings;
  controls?: HomeControls;
  onOpen?: () => void;
}) {
  const ready = snapshot?.status === 'ready';
  const readings = ready ? snapshot.readings : [];
  const lights = ready ? snapshot.lights : [];
  const selected = settings ?? defaultHomeSettings(readings, lights);
  const reading = readings.find(({ id }) => selected.readingId === id);
  const selectedLights = lights.filter(({ id }) => selected.lightIds.includes(id));
  const lightName = selectedLights.length === 1 ? selectedLights[0].name : 'Selected lights';
  const detail = reading && thermostatStatus(reading, preferences);
  const missing = (selected.readingId && !reading) || selectedLights.length !== selected.lightIds.length;

  return (
    <Panel as="article" className="module indoor-home">
      <header>
        <h2>Climate &amp; lights</h2>
        {onOpen && <Button shape="circle" variant="quiet" aria-label="Open Home app" onClick={onOpen}>
          <ArrowUpRight size={18} aria-hidden="true" />
        </Button>}
      </header>
      {ready ? <>
        <div className="indoor-home-summary">
          {reading && <div className="indoor-home-reading">
            <p title={reading.name}>{reading.name}</p>
            <strong>{reading.value === null ? 'Unavailable' : formatReading(reading.value, reading.kind, preferences)}</strong>
            {detail && <small>{detail}</small>}
          </div>}
          {selectedLights.length > 0 && <div className="indoor-home-lights">
            <p title={lightName}>{lightName}</p>
            <LightControl lights={selectedLights} name={lightName} controls={controls} />
          </div>}
          {!reading && !selectedLights.length && <p className="indoor-home-status">
            {missing ? 'Selected devices unavailable.' : 'Choose dashboard devices in Settings.'}
          </p>}
        </div>
        {controls?.error && <p className="indoor-home-status" role="alert">{controls.error}</p>}
      </> : <p className="indoor-home-status" role="status">{homeStatus(snapshot)}</p>}
    </Panel>
  );
}
