import { useId, useState, type CSSProperties } from 'react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatTime } from '../../lib/format';
import { formatReading, thermostatDialParts } from './presentation';
import { thermostatHistoryMs, type HomeReading, type ThermostatHistory } from './types';
import { useThermostatHistory } from './useHomeAssistant';

export function ThermostatCard({ reading, preferences, showHistory, sample }: {
  reading: HomeReading;
  preferences: RegionalPreferences;
  showHistory: boolean;
  sample?: ThermostatHistory;
}) {
  const heading = useId();
  const tone = reading.mode === 'heating' ? 'heat' : reading.mode === 'cooling' ? 'cool' : undefined;
  const mode = reading.mode?.replaceAll('_', ' ').replace(/^./, (character) => character.toUpperCase());
  const temperature = (degrees: number) => formatReading(degrees, 'thermostat', preferences);
  const dial = reading.value === null ? undefined : thermostatDialParts(reading.value, preferences);
  // Leave room for localized signs, separators, and units as well as the digits.
  const dialTextWidth = dial?.reduce((width, { type, value }) => {
    const characters = Array.from(value.replace(/\p{Cf}/gu, '')).length;
    return width + characters * (type === 'unit' ? 0.35 : 0.68);
  }, 0) ?? 1;

  return <section className="home-thermostat" aria-labelledby={heading} data-tone={tone} data-history={showHistory}>
    <header className="home-thermostat-header">
      <h3 id={heading} title={reading.name}>{reading.name}</h3>
      {mode && <span className="home-thermostat-mode">{mode}</span>}
    </header>
    <div className="home-thermostat-readings">
      <div className="home-thermostat-present">
        <div className="home-thermostat-dial" role="group" aria-label="Indoor temperature">
          <strong style={{ '--thermostat-text-width': dialTextWidth } as CSSProperties}>{dial ? dial.map(({ type, value }, index) =>
            <span key={index} className={type === 'unit' ? 'home-thermostat-unit' : undefined}>{value}</span>) : '—'}</strong>
        </div>
        {!dial && <small>Unavailable</small>}
        {reading.target != null && <small>Set to <b>{temperature(reading.target)}</b></small>}
      </div>
      {showHistory && <TemperatureTrend key={reading.id} id={reading.id} sample={sample} preferences={preferences} />}
    </div>
  </section>;
}

function TemperatureTrend({ id, sample, preferences }: {
  id: string;
  sample?: ThermostatHistory;
  preferences: RegionalPreferences;
}) {
  const history = useThermostatHistory(sample ? undefined : id);
  const data = sample ?? history;
  if (!data || data.temperatures.length < 2 || !data.temperatures.some((value) => value !== null)) {
    return <div className="home-thermostat-trend">
      <h4>Last 8 hr</h4>
      <p>{data === undefined ? 'Loading history…' : data === null ? 'History unavailable' : 'No recorded history'}</p>
    </div>;
  }
  return <TemperatureChart data={data} preferences={preferences} />;
}

function TemperatureChart({ data: { end, temperatures, activity = [] }, preferences }: {
  data: ThermostatHistory;
  preferences: RegionalPreferences;
}) {
  const [selected, setSelected] = useState<number>();
  const gradient = useId();
  const last = temperatures.length - 1;
  const index = Math.min(selected ?? last, last);
  const reading = temperatures[index];
  const start = end - thermostatHistoryMs;
  const selectedAt = start + thermostatHistoryMs * index / last;
  const time = formatTime(new Date(selectedAt), preferences);
  const historyAt = Math.min(selectedAt, end - 1);
  const selectedRun = activity.find((period) => period.start <= historyAt && historyAt < period.end);
  const run = selected === undefined ? activity.at(-1) : selectedRun;
  const activityLabel = (action: 'heating' | 'cooling') => action === 'heating' ? 'Heat' : 'Cool';
  const number = new Intl.NumberFormat(preferences.locale);
  const runTime = run && formatTime(new Date(run.start), preferences);
  const runMinutes = run ? Math.floor((run.end - run.start) / 60_000) : 0;
  const clipped = run?.start === start;
  const duration = runMinutes > 0 ? `${clipped ? '≥' : ''}${number.format(runMinutes)} min` : '<1 min';
  const runStartLabel = clipped ? 'At window start' : 'Started at';
  const activityX = (at: number) => (at - start) / thermostatHistoryMs * 160;
  const value = reading === null ? 'No reading' : formatReading(reading, 'thermostat', preferences, 1);
  const displayUnit = (degrees: number) => preferences.temperatureUnit === 'F' ? degrees * 1.8 + 32 : degrees;
  const values = temperatures.map((degrees) => degrees === null ? null : displayUnit(degrees));
  const available = values.filter((degrees) => degrees !== null);
  const bottom = Math.floor(Math.min(...available));
  const top = Math.max(bottom + 2, Math.ceil(Math.max(...available)));
  const x = (position: number) => position / last * 160;
  const y = (degrees: number) => 52 - (degrees - bottom) / (top - bottom) * 48;
  const segments: string[] = [];
  const fills: string[] = [];
  let startX = '';
  let points: string[] = [];
  function closeSegment() {
    if (!points.length) return;
    const segment = 'M' + points.join(' L');
    segments.push(points.length === 1 ? `${segment} h0.1` : segment);
    if (points.length > 1) fills.push(`${segment} V52 H${startX} Z`);
    points = [];
  }
  values.forEach((degrees, position) => {
    if (degrees === null) {
      closeSegment();
      return;
    }
    const positionX = x(position).toFixed(1);
    if (!points.length) startX = positionX;
    points.push(`${positionX} ${y(degrees).toFixed(1)}`);
  });
  closeSegment();
  const chartValue = values[index];
  const cursor = {
    '--history-x': `${index / last * 100}%`,
    '--history-y': chartValue === null ? undefined : `${y(chartValue) / 56 * 100}%`,
  } as CSSProperties;

  return <div className="home-thermostat-trend" data-scrubbing={selected !== undefined}>
    <div className="home-thermostat-trend-heading">
      <h4 aria-label="Last eight hours">8 hr</h4>
      <output aria-live="off">{value}</output>
    </div>
    <div className="home-thermostat-chart">
      <div className="home-thermostat-axis" aria-hidden="true"><span>{number.format(top)}°</span><span>{number.format(bottom)}°</span></div>
      <div>
        <div className="home-thermostat-plot" style={cursor}>
          <svg viewBox="0 0 160 56" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id={gradient} x2="0%" y2="100%">
              <stop offset="0%" stopColor="currentColor" stopOpacity=".18" />
              <stop offset="100%" stopColor="currentColor" stopOpacity=".02" />
            </linearGradient></defs>
            {activity.map((period) => <rect key={period.start} className="home-thermostat-activity" data-action={period.action}
              x={activityX(period.start)} y={4} width={activityX(period.end) - activityX(period.start)} height={48} />)}
            <path className="home-thermostat-grid" d="M0 4H160 M0 52H160" />
            <path d={fills.join(' ')} fill={`url(#${gradient})`} />
            <path className="home-thermostat-line" d={segments.join(' ')} />
            {activity.map((period) => {
              const from = activityX(period.start);
              const to = activityX(period.end);
              return <path key={period.start} className="home-thermostat-runtime-bar" data-action={period.action}
                d={`M${from} 49V54H${to}`} />;
            })}
          </svg>
          <span className="home-thermostat-cursor" aria-hidden="true" />
          {chartValue !== null && <span className="home-thermostat-dot" aria-hidden="true" />}
          <input type="range" min={0} max={last} value={index}
            aria-label="Indoor temperature over the last eight hours" aria-valuetext={selectedRun && run
              ? `${value}, ${time}, ${activityLabel(run.action)}, ${runStartLabel} ${runTime}, ${duration}`
              : `${value}, ${time}`}
            onChange={(event) => setSelected(event.currentTarget.valueAsNumber)}
            onPointerUp={() => setSelected(undefined)}
            onPointerCancel={() => setSelected(undefined)}
            onBlur={() => setSelected(undefined)} />
        </div>
        <div className="home-thermostat-hours" aria-hidden="true"><span>8 hr ago</span><span>{selected === undefined ? 'Now' : time}</span></div>
      </div>
    </div>
    <div className="home-thermostat-runtime">
      {run ? <>
        <span className="home-thermostat-runtime-label" data-action={run.action}>{activityLabel(run.action)} {duration}</span>
        <span aria-label={`${runStartLabel} ${runTime}`}>{clipped ? 'From' : 'At'} {runTime}</span>
      </> : <>
        <span>{selected === undefined ? 'No recorded runs in the last 8 hr' : 'No recorded run'}</span>
        {selected !== undefined && <span>{time}</span>}
      </>}
    </div>
  </div>;
}
