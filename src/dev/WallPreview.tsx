import { Workspace } from './Workspace';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button, Select } from '../ui/Controls';
import { defaultWallScenarios, readWallScenarios, wallScenarioKeys, wallScenarios, type WallScenarios } from './wallScenarios';
import './wall-preview.css';

const panelWidth = 1440;
const panelHeight = 2560;
const panelPixelsPerInch = panelWidth / 11.91;
const calibrationKey = 'daylight-wall-preview-css-pixels-per-inch';
const minPixelsPerInch = 48;
const maxPixelsPerInch = 240;
const scenarioLabels = { weather: 'Weather', calendar: 'Calendar', home: 'Home Assistant', sonos: 'Sonos', network: 'Response speed' };

function readCalibration() {
  try {
    const value = Number(localStorage.getItem(calibrationKey));
    if (value >= minPixelsPerInch && value <= maxPixelsPerInch) return value;
  } catch {
    // Calibration still works if the browser blocks storage.
  }
  return 96;
}

export function WallPreview() {
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [preview, setPreview] = useState(() => {
    const query = new URLSearchParams(window.location.search);
    return { mock: query.get('mock-wall') !== '0', scenarios: readWallScenarios(query), view: 'wall', run: 0 };
  });
  const [fitScale, setFitScale] = useState(0);
  const [actualSize, setActualSize] = useState(false);
  const [pixelsPerInch, setPixelsPerInch] = useState(readCalibration);
  const scale = actualSize ? pixelsPerInch / panelPixelsPerInch : fitScale;

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;

    const resize = () => {
      setFitScale(Math.min(element.clientWidth / panelWidth, element.clientHeight / panelHeight, 1));
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function updatePreview(mock: boolean, scenarios: WallScenarios) {
    const currentView = frame.current?.contentWindow?.location.search;
    const view = currentView ? new URLSearchParams(currentView).get('view') ?? 'wall' : preview.view;
    const bookmark = new URLSearchParams({ view: 'wall-preview', ...scenarios });
    bookmark.set('mock-wall', mock ? '1' : '0');
    window.history.replaceState(null, '', `?${bookmark}`);
    setPreview({ mock, scenarios, view, run: preview.run + 1 });
  }

  const frameQuery = new URLSearchParams({ view: preview.view });
  if (preview.mock) {
    frameQuery.set('mock-wall', '1');
    for (const key of wallScenarioKeys) frameQuery.set(key, preview.scenarios[key]);
  }

  return (
    <Workspace controls={<>
      <section className="dev-section" aria-labelledby="wall-preview-display">
        <h2 id="wall-preview-display">Display</h2>
        <p>24.5″ · 1440 × 2560 · {Math.round(scale * 100)}% scale</p>
        <div className="wall-simulator-controls" role="group" aria-label="Preview scale">
          <Button aria-pressed={!actualSize} onClick={() => setActualSize(false)}>Fit to window</Button>
          <Button aria-pressed={actualSize} onClick={() => setActualSize(true)}>Actual size</Button>
        </div>
        {actualSize && (
          <div className="wall-simulator-calibration">
            <label>
              Adjust until the bar measures 1 inch on your screen.
              <input type="range" min={minPixelsPerInch} max={maxPixelsPerInch} value={pixelsPerInch}
                onChange={(event) => {
                  const value = event.currentTarget.valueAsNumber;
                  setPixelsPerInch(value);
                  try {
                    localStorage.setItem(calibrationKey, String(value));
                  } catch {
                    // Keep the current calibration for this session.
                  }
                }} />
            </label>
            <div className="wall-simulator-ruler-scroll" aria-hidden="true">
              <div className="wall-simulator-ruler" style={{ width: pixelsPerInch }} />
            </div>
            <p>Use the preview scrollbars or focus the preview and use the arrow keys. Recalibrate after changing displays or browser zoom.</p>
          </div>
        )}
      </section>
      <section className="dev-section" aria-labelledby="wall-preview-data">
        <h2 id="wall-preview-data">Data source</h2>
        <div className="wall-simulator-controls" role="group" aria-labelledby="wall-preview-data">
          <Button aria-pressed={!preview.mock} onClick={() => { if (preview.mock) updatePreview(false, preview.scenarios); }}>Live data</Button>
          <Button aria-pressed={preview.mock} onClick={() => { if (!preview.mock) updatePreview(true, preview.scenarios); }}>Mock data</Button>
        </div>
        {preview.mock && <>
          <div className="dev-fields">
            {wallScenarioKeys.map((key) => (
              <label key={key}>{scenarioLabels[key]}
                <Select value={preview.scenarios[key]} onChange={(event) => {
                  updatePreview(true, { ...preview.scenarios, [key]: event.currentTarget.value });
                }}>
                  {Object.entries(wallScenarios[key]).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
              </label>
            ))}
          </div>
          {preview.scenarios.home === 'package' && <Button onClick={() => updatePreview(true, preview.scenarios)}>
            Replay delivery
          </Button>}
          <p>Edits stay in this preview and reset when scenarios change.</p>
          <Button variant="quiet" onClick={() => updatePreview(true, defaultWallScenarios)}>Reset mock data</Button>
        </>}
      </section>
    </>}>
      <div className="wall-simulator-workspace">
        <div ref={stage} className="wall-simulator-stage" data-actual-size={actualSize}
          role="region" aria-label="Wall display preview" tabIndex={actualSize ? 0 : undefined}>
          <div className="wall-simulator-screen" style={{ width: panelWidth * scale, height: panelHeight * scale }}>
            <iframe key={preview.run} ref={frame} title="Daylight wall" src={`/?${frameQuery}`} width={panelWidth} height={panelHeight}
              style={{ transform: `scale(${scale})` }} />
          </div>
        </div>
      </div>
    </Workspace>
  );
}
