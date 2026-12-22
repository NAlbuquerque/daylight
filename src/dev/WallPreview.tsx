import { GripVertical, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Select } from '../ui/Controls';
import { defaultWallScenarios, readWallScenarios, wallScenarioKeys, wallScenarios, type WallScenarios } from './wallScenarios';
import './wall-preview.css';

const panelWidth = 1440;
const panelHeight = 2560;
const panelPixelsPerInch = panelWidth / 11.91;
const calibrationKey = 'daylight-wall-preview-css-pixels-per-inch';
const minPixelsPerInch = 48;
const maxPixelsPerInch = 240;
const defaultRailWidth = 304;
const minRailWidth = 220;
const maxRailWidth = 520;
const railStep = 16;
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
  const railDrag = useRef<{ pointerId: number; x: number; width: number } | null>(null);
  const [preview, setPreview] = useState(() => {
    const query = new URLSearchParams(window.location.search);
    return { mock: query.get('mock-wall') !== '0', scenarios: readWallScenarios(query), view: 'wall', run: 0 };
  });
  const [fitScale, setFitScale] = useState(0);
  const [actualSize, setActualSize] = useState(false);
  const [pixelsPerInch, setPixelsPerInch] = useState(readCalibration);
  const [railOpen, setRailOpen] = useState(() => window.innerWidth >= 600);
  const [railWidth, setRailWidth] = useState(defaultRailWidth);
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
  const [resizing, setResizing] = useState(false);
  const railMax = Math.min(maxRailWidth, Math.floor(viewportWidth * 0.65));
  const railMin = Math.min(minRailWidth, railMax);
  const visibleRailWidth = Math.min(railMax, Math.max(railMin, railWidth));
  const scale = actualSize ? pixelsPerInch / panelPixelsPerInch : fitScale;

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;

    const resize = () => {
      setFitScale(Math.min(element.clientWidth / panelWidth, element.clientHeight / panelHeight, 1));
      setViewportWidth(window.innerWidth);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function resizeRail(width: number) {
    setRailWidth(Math.min(railMax, Math.max(railMin, width)));
  }

  function resizeRailWithKeyboard(event: KeyboardEvent) {
    switch (event.key) {
      case 'ArrowLeft': resizeRail(visibleRailWidth + railStep); break;
      case 'ArrowRight': resizeRail(visibleRailWidth - railStep); break;
      case 'Home': resizeRail(railMin); break;
      case 'End': resizeRail(railMax); break;
      default: return;
    }
    event.preventDefault();
  }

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
    <main className="wall-simulator" data-resizing={resizing}>
      <div className="wall-simulator-workspace">
        <div ref={stage} className="wall-simulator-stage" data-actual-size={actualSize}
          role="region" aria-label="Wall display preview" tabIndex={actualSize ? 0 : undefined}>
          <div className="wall-simulator-screen" style={{ width: panelWidth * scale, height: panelHeight * scale }}>
            <iframe key={preview.run} ref={frame} title="Daylight wall" src={`/?${frameQuery}`} width={panelWidth} height={panelHeight}
              style={{ transform: `scale(${scale})` }} />
          </div>
        </div>
      </div>
      {railOpen && (
        <div className="wall-simulator-divider" role="separator" aria-label="Resize controls" aria-orientation="vertical"
          aria-controls="wall-preview-controls" aria-valuemin={railMin} aria-valuemax={railMax}
          aria-valuenow={visibleRailWidth} aria-valuetext={`${visibleRailWidth} pixels`} tabIndex={0}
          onKeyDown={resizeRailWithKeyboard}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            railDrag.current = { pointerId: event.pointerId, x: event.clientX, width: visibleRailWidth };
            setResizing(true);
          }}
          onPointerMove={(event) => {
            const drag = railDrag.current;
            if (drag?.pointerId === event.pointerId) resizeRail(drag.width + drag.x - event.clientX);
          }}
          onLostPointerCapture={(event) => {
            if (railDrag.current?.pointerId !== event.pointerId) return;
            railDrag.current = null;
            setResizing(false);
          }}>
          <GripVertical size={14} aria-hidden="true" />
        </div>
      )}
      <aside className="wall-simulator-rail" aria-label="Wall preview controls" data-open={railOpen}
        style={{ width: railOpen ? visibleRailWidth : undefined }}>
        <header className="wall-simulator-header">
          {railOpen && <h1>Wall preview</h1>}
          <Button shape="circle" variant="quiet" aria-expanded={railOpen} aria-controls="wall-preview-controls"
            aria-label={railOpen ? 'Collapse controls' : 'Show controls'}
            title={railOpen ? 'Collapse controls' : 'Show controls'} onClick={() => setRailOpen(!railOpen)}>
            {railOpen ? <PanelRightClose size={16} aria-hidden="true" /> : <PanelRightOpen size={16} aria-hidden="true" />}
          </Button>
        </header>
        <div id="wall-preview-controls" className="wall-simulator-tools" hidden={!railOpen}>
          <section className="wall-simulator-section" aria-labelledby="wall-preview-display">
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
          <section className="wall-simulator-section" aria-labelledby="wall-preview-data">
            <h2 id="wall-preview-data">Data source</h2>
            <div className="wall-simulator-controls" role="group" aria-labelledby="wall-preview-data">
              <Button aria-pressed={!preview.mock} onClick={() => { if (preview.mock) updatePreview(false, preview.scenarios); }}>Live data</Button>
              <Button aria-pressed={preview.mock} onClick={() => { if (!preview.mock) updatePreview(true, preview.scenarios); }}>Mock data</Button>
            </div>
            {preview.mock && <>
              <div className="wall-simulator-scenarios">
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
          <a className="wall-simulator-lab-link" href="?view=modules">Module lab</a>
        </div>
      </aside>
    </main>
  );
}
