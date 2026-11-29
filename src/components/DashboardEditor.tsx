import { Button, Input, Select } from '../ui/Controls';
import { Panel } from '../ui/Panel';
import type { DashboardConfiguration, ModuleId, ModuleSize } from '../domain/dashboard';
import { moduleCatalog, moduleSizes, reorderModules } from '../domain/dashboard';

interface Props {
  configuration: DashboardConfiguration;
  onChange: (configuration: DashboardConfiguration) => void;
  onReset: () => void;
  onTodaySettings: () => void;
}

function updateModule(configuration: DashboardConfiguration, id: ModuleId, changes: Partial<{ enabled: boolean; size: ModuleSize }>): DashboardConfiguration {
  return { ...configuration, modules: configuration.modules.map((module) => module.id === id ? { ...module, ...changes } : module) };
}

export function DashboardEditor({ configuration, onChange, onReset, onTodaySettings }: Props) {
  const preferences = configuration.regionalPreferences;
  function changePreferences(changes: Partial<DashboardConfiguration['regionalPreferences']>) {
    onChange({ ...configuration, regionalPreferences: { ...preferences, ...changes } });
  }

  return (
    <Panel as="section" className="editor" aria-label="Phone-friendly dashboard editor">
      <div className="editor-heading">
        <div><p>Phone-friendly configuration</p><h1>Arrange your dashboard</h1></div>
        <Button variant="quiet" onClick={onReset}>Reset demo</Button>
      </div>
      <p className="intro">The wall display and phone editor share this saved layout.</p>
      <div className="settings">
        <h2>Modules</h2>
        {configuration.modules.map((module, index) => {
          const label = moduleCatalog[module.id].label;
          return (
            <div className="module-row" key={module.id}>
              <label>
                <Input type="checkbox" checked={module.enabled} onChange={(event) => {
                  onChange(updateModule(configuration, module.id, { enabled: event.currentTarget.checked }));
                }} />
                {label}
              </label>
              <Select aria-label={`${label} size`} value={module.size} onChange={(event) => {
                onChange(updateModule(configuration, module.id, { size: event.currentTarget.value as ModuleSize }));
              }}>
                {moduleSizes.map((size) => (
                  <option key={size} value={size}>{size === 'tall' ? 'Tall (2 rows)' : size[0].toUpperCase() + size.slice(1)}</option>
                ))}
              </Select>
              <span className="module-order-actions">
                <Button aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => {
                  onChange({ ...configuration, modules: reorderModules(configuration.modules, module.id, 'up') });
                }}>↑</Button>
                <Button aria-label={`Move ${label} down`} disabled={index === configuration.modules.length - 1} onClick={() => {
                  onChange({ ...configuration, modules: reorderModules(configuration.modules, module.id, 'down') });
                }}>↓</Button>
              </span>
            </div>
          );
        })}
        <Button variant="quiet" onClick={onTodaySettings}>Today settings</Button>
      </div>
      <div className="settings regional">
        <h2>Regional settings</h2>
        <label>Temperature
          <Select value={preferences.temperatureUnit} onChange={(event) => changePreferences({
            temperatureUnit: event.currentTarget.value as 'F' | 'C',
          })}>
            <option value="F">Fahrenheit</option><option value="C">Celsius</option>
          </Select>
        </label>
        <label>Time format
          <Select value={preferences.timeFormat} onChange={(event) => changePreferences({
            timeFormat: event.currentTarget.value as '12h' | '24h',
          })}>
            <option value="12h">12-hour</option><option value="24h">24-hour</option>
          </Select>
        </label>
        <label>Time zone
          <Select value={preferences.timeZone} onChange={(event) => changePreferences({ timeZone: event.currentTarget.value })}>
            <option value="America/New_York">Eastern</option>
            <option value="America/Chicago">Central</option>
            <option value="America/Denver">Mountain</option>
            <option value="America/Los_Angeles">Pacific</option>
          </Select>
        </label>
      </div>
    </Panel>
  );
}
