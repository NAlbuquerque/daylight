import { Droplet, Lightbulb, Thermometer } from 'lucide-react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { Button } from '../../ui/Controls';
import { formatReading, thermostatStatus } from './presentation';
import type { HomeControls, HomeLight, HomeReading } from './types';

export function ReadingRow({ reading, preferences }: { reading: HomeReading; preferences: RegionalPreferences }) {
  const Icon = reading.kind === 'humidity' ? Droplet : Thermometer;
  const detail = thermostatStatus(reading, preferences);
  return <li className="home-device-row">
    <div><Icon size={22} aria-hidden="true" /><span>{reading.name}{detail && <small>{detail}</small>}</span></div>
    <strong>{reading.value === null ? 'Unavailable' : formatReading(reading.value, reading.kind, preferences)}</strong>
  </li>;
}

export function LightControl({ lights, name, controls }: { lights: HomeLight[]; name: string; controls?: HomeControls }) {
  const available = lights.filter(({ on }) => on !== null);
  const onCount = available.filter(({ on }) => on).length;
  const allOn = onCount === lights.length;
  const allOff = available.length === lights.length && onCount === 0;
  const status = !available.length ? 'Unavailable' : allOff ? 'Off' : allOn ? 'On' : `${onCount} of ${lights.length} on`;
  const disabled = !controls || controls.pending || !available.length;
  return <Button className="home-light-toggle" variant={onCount > 0 ? 'soft' : 'secondary'}
    aria-label={name} aria-pressed={allOn ? true : allOff || !available.length ? false : 'mixed'} aria-disabled={disabled}
    onClick={() => {
      if (!disabled) void controls.setLights(available.map(({ id }) => id), onCount !== available.length);
    }}>
    <Lightbulb size={18} aria-hidden="true" /><span>{status}</span>
  </Button>;
}
