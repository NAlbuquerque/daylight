import { AppearanceControl } from '../ui/AppearanceControl';
import { Select } from '../ui/Controls';
import { Panel } from '../ui/Panel';
import { useState } from 'react';
import { DashboardModuleView, type DashboardModuleData } from '../components/DashboardModuleView';
import { ModuleGrid, ModuleSlot } from '../components/ModuleLayout';
import { defaultConfiguration, moduleLabels, moduleSizes, type ModuleId, type ModuleSize } from '../domain/dashboard';
import './module-lab.css';

const scenarios: Record<string, { label: string; data?: DashboardModuleData }> = {
  typical: { label: 'Typical day', data: { clock: new Date('2026-12-06T07:42:00-05:00') } },
  long: {
    label: 'Long event title',
    data: {
      agenda: {
        status: 'ready',
        events: [{
          startsAt: '2026-12-06T15:30:00-05:00',
          title: 'After-school winter concert rehearsal and family pickup',
          detail: 'Meet at the performing arts entrance on the north side of the school.',
          color: 'orange',
        }],
      },
    },
  },
  empty: { label: 'Empty day', data: { agenda: { status: 'ready', events: [] } } },
  offline: { label: 'Offline', data: { agenda: { status: 'offline' }, weather: { status: 'offline' } } },
};

const scenarioOptions: Record<ModuleId, readonly string[]> = {
  clock: ['typical'],
  weather: ['typical', 'offline'],
  agenda: ['typical', 'long', 'empty', 'offline'],
  home: ['typical'],
  countdown: ['typical'],
};
const sizeLabels: Record<ModuleSize, string> = { small: 'Small', medium: 'Medium', tall: 'Tall (2 rows)', wide: 'Wide' };
const moduleIds = Object.keys(moduleLabels) as ModuleId[];
const { regionalPreferences } = defaultConfiguration;

export function ModuleLab() {
  const [moduleId, setModuleId] = useState<ModuleId>('weather');
  const [scenario, setScenario] = useState('typical');
  const [previewWidth, setPreviewWidth] = useState('620');
  const neighbors = moduleIds.filter((id) => id !== moduleId).slice(0, 2);

  return (
    <main className="module-lab">
      <header className="module-lab-header">
        <div><h1>Module lab</h1><p>Compare one module across every dashboard size.</p></div>
        <div className="editor-utilities"><AppearanceControl /><a href="/">Open dashboard</a></div>
      </header>
      <div className="module-lab-controls">
        <label>Module
          <Select value={moduleId} onChange={(event) => {
            setModuleId(event.target.value as ModuleId);
            setScenario('typical');
          }}>
            {moduleIds.map((id) => <option key={id} value={id}>{moduleLabels[id]}</option>)}
          </Select>
        </label>
        <label>Sample data
          <Select value={scenario} onChange={(event) => setScenario(event.target.value)}>
            {scenarioOptions[moduleId].map((key) => <option key={key} value={key}>{scenarios[key].label}</option>)}
          </Select>
        </label>
        <label>Preview width
          <Select value={previewWidth} onChange={(event) => setPreviewWidth(event.target.value)}>
            <option value="620">Wall (620 px)</option>
            <option value="380">Compact (380 px)</option>
          </Select>
        </label>
      </div>
      <div className="module-lab-previews" data-preview-width={previewWidth}>
        {moduleSizes.map((size) => (
          <section key={size} aria-labelledby={`lab-${size}`}>
            <h2 id={`lab-${size}`}>{sizeLabels[size]}</h2>
            <Panel surface="frame" className="wall-preview module-lab-stage">
              <ModuleGrid>
                <ModuleSlot size={size}>
                  <div className="module-content"><div>
                    <DashboardModuleView id={moduleId} preferences={regionalPreferences} data={scenarios[scenario].data} />
                  </div></div>
                </ModuleSlot>
                {size === 'tall' ? neighbors.map((id) => (
                  <ModuleSlot size="small" key={id}>
                    <div className="module-content" inert>
                      <div><DashboardModuleView id={id} preferences={regionalPreferences} data={scenarios.typical.data} /></div>
                    </div>
                  </ModuleSlot>
                )) : null}
              </ModuleGrid>
            </Panel>
          </section>
        ))}
      </div>
    </main>
  );
}
