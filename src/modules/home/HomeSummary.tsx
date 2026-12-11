import type { RegionalPreferences } from '../../domain/dashboard';
import { LightControl } from './HomeDevices';
import { ThermostatCard } from './ThermostatCard';
import { formatReading, thermostatStatus } from './presentation';
import { defaultHomeSettings, type HomeSettings } from './settings';
import type { HomeControls, HomeSnapshot, ThermostatHistory } from './types';

export function HomeSummary({ snapshot: { readings, lights }, preferences, settings, controls, thermostatHistory }: {
  snapshot: Extract<HomeSnapshot, { status: 'ready' }>;
  preferences: RegionalPreferences;
  settings?: HomeSettings;
  controls?: HomeControls;
  thermostatHistory?: ThermostatHistory | null;
}) {
  const selected = settings ?? defaultHomeSettings(readings, lights);
  const reading = readings.find(({ id }) => selected.readingId === id);
  const selectedLights = lights.filter(({ id }) => selected.lightIds.includes(id));
  const lightName = selectedLights.length === 1 ? selectedLights[0].name : 'Selected lights';
  const detail = reading && thermostatStatus(reading, preferences);
  const missing = (selected.readingId && !reading) || selectedLights.length !== selected.lightIds.length;

  return <div className="indoor-home-summary" data-thermostat={reading?.kind === 'thermostat'}>
    {reading?.kind === 'thermostat' ? <ThermostatCard reading={reading} preferences={preferences}
      showHistory={selected.showThermostatHistory !== false} history={thermostatHistory} /> : reading && <div className="indoor-home-reading">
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
  </div>;
}
