import { AppearanceControl } from '../ui/AppearanceControl';
import { Select } from '../ui/Controls';
import { Panel } from '../ui/Panel';
import { useState } from 'react';
import { DashboardModuleView, type DashboardModuleData } from '../components/DashboardModuleView';
import { ModuleGrid, ModuleSlot } from '../components/ModuleLayout';
import { defaultConfiguration, moduleCatalog, moduleIds, moduleSizes, type ModuleId, type ModuleSize } from '../domain/dashboard';
import { LetterBoard } from '../modules/letter-board/LetterBoard';
import { defaultBoardMessage } from '../modules/letter-board/message';
import { todayFixtures } from '../modules/today/fixtures';
import { defaultTodaySettings } from '../modules/today/settings';
import { TodaySettingsFields } from '../modules/today/TodaySettingsFields';
import './module-lab.css';

type Fixture = { label: string; data?: DashboardModuleData };
type Preview = ModuleId | 'letter-board';
const typical = { label: 'Typical day' };
const fixtures: Record<ModuleId, Record<string, Fixture>> = {
  clock: { typical: { ...typical, data: { clock: new Date('2026-12-06T07:42:00-05:00') } } },
  weather: { typical, offline: { label: 'Offline', data: { weather: { status: 'offline' } } } },
  agenda: Object.fromEntries(Object.entries(todayFixtures).map(([key, fixture]) => {
    const travel = 'travel' in fixture ? fixture.travel : undefined;
    return [key, {
      label: fixture.label,
      data: { agenda: fixture.data, travel: travel?.estimate, clock: travel?.clock },
    }];
  })),
  home: { typical },
  countdown: { typical },
};
const sizeLabels: Record<ModuleSize, string> = { small: 'Small', medium: 'Medium', tall: 'Tall (2 rows)', wide: 'Wide' };
const { regionalPreferences } = defaultConfiguration;

export function ModuleLab() {
  const [preview, setPreview] = useState<Preview>('weather');
  const [scenario, setScenario] = useState('typical');
  const [previewWidth, setPreviewWidth] = useState('620');
  const [todaySettings, setTodaySettings] = useState(defaultTodaySettings);
  const [boardMessage, setBoardMessage] = useState(defaultBoardMessage);
  const moduleId = preview === 'letter-board' ? null : preview;
  const neighbors = moduleIds.filter((id) => id !== moduleId).slice(0, 2);

  return (
    <main className="module-lab">
      <header className="module-lab-header">
        <div><h1>Module lab</h1><p>Preview dashboard modules and the portrait letter board.</p></div>
        <div className="editor-utilities"><AppearanceControl /><a href="/">Open dashboard</a></div>
      </header>
      <div className="module-lab-controls">
        <label>Module
          <Select value={preview} onChange={(event) => {
            setPreview(event.currentTarget.value as Preview);
            setScenario('typical');
          }}>
            {moduleIds.map((id) => <option key={id} value={id}>{moduleCatalog[id].label}</option>)}
            <option value="letter-board">Letter board</option>
          </Select>
        </label>
        {moduleId ? <label>Sample data
          <Select value={scenario} onChange={(event) => setScenario(event.target.value)}>
            {Object.entries(fixtures[moduleId]).map(([key, fixture]) => (
              <option key={key} value={key}>{fixture.label}</option>
            ))}
          </Select>
        </label> : null}
        <label>Preview width
          <Select value={previewWidth} onChange={(event) => setPreviewWidth(event.target.value)}>
            <option value="620">Standard (620 px)</option>
            <option value="380">Compact (380 px)</option>
          </Select>
        </label>
      </div>
      {moduleId === 'agenda' ? (
        <Panel className="module-lab-settings">
          <TodaySettingsFields value={todaySettings} onChange={setTodaySettings} />
        </Panel>
      ) : null}
      {moduleId ? (
      <div className="module-lab-previews" data-preview-width={previewWidth}>
        {moduleSizes.map((size) => (
          <section key={size} aria-labelledby={`lab-${size}`}>
            <h2 id={`lab-${size}`}>{sizeLabels[size]}</h2>
            <div className="wall-preview module-lab-stage">
              <ModuleGrid>
                <ModuleSlot size={size}>
                  <div className="module-content"><div>
                    <DashboardModuleView id={moduleId} preferences={regionalPreferences}
                      data={fixtures[moduleId][scenario].data} moduleSettings={{ agenda: todaySettings }} />
                  </div></div>
                </ModuleSlot>
                {size === 'tall' ? neighbors.map((id) => (
                  <ModuleSlot size="small" key={id}>
                    <div className="module-content" inert>
                      <div><DashboardModuleView id={id} preferences={regionalPreferences} data={fixtures[id].typical.data} /></div>
                    </div>
                  </ModuleSlot>
                )) : null}
              </ModuleGrid>
            </div>
          </section>
        ))}
      </div>
      ) : (
        <div className="module-lab-previews module-lab-board" data-preview-width={previewWidth}>
          <LetterBoard as="section" message={boardMessage} canEdit onChange={setBoardMessage} />
        </div>
      )}
    </main>
  );
}
