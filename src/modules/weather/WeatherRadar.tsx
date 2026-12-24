import { Skeleton } from '../../ui/Skeleton';
import { ChevronRight, Expand, MapPin, Pause, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatTime } from '../../lib/format';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { weatherConditions, type DailyForecast, type PrecipitationStep } from './forecast';
import { WeatherSheet } from './WeatherSheet';

const radarUrl = '/api/weather?radar=';
const quarterHour = 15 * 60_000;

function wet(condition?: DailyForecast['condition']) {
  return condition === 'rain' || condition === 'snow' || condition === 'storm';
}

type RadarFrames = { status: 'ready'; frames: number[]; run?: number } | { status: 'offline' | 'unavailable' };

function hasRadarEchoes(image: HTMLImageElement): boolean | undefined {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 90;
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  try {
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] > 0) return true;
    }
    return false;
  } catch {
    return undefined;
  }
}

function useRadarFrames(future: boolean, retry: number) {
  const [catalog, setCatalog] = useState<RadarFrames>();
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      let next: RadarFrames = { status: 'offline' };
      try {
        const response = await fetch(radarUrl + (future ? 'forecast' : 'frames'), {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(future ? 9500 : 7000)]),
        });
        if (response.ok) next = await response.json() as RadarFrames;
      } catch { /* The panel supplies an unavailable state. */ }
      if (controller.signal.aborted) return;
      if (next.status === 'ready' && !next.frames.length) next = { status: 'offline' };
      setCatalog(next);
      const delay = next.status === 'offline' ? 60_000 : 5 * 60_000;
      const nextQuarter = quarterHour - Date.now() % quarterHour;
      timer = setTimeout(refresh, future ? Math.min(delay, nextQuarter + 1000) : delay);
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [future, retry]);
  return { catalog, clear: () => setCatalog(undefined) };
}

export function WeatherRadar({ location, preferences, temperature, now, outlook, current }: {
  location?: string; preferences: RegionalPreferences; temperature?: string; now: number;
  outlook?: PrecipitationStep[]; current?: DailyForecast['condition'];
}) {
  const [expanded, expand] = useState(false);
  const [zoom, setZoom] = useState('local');
  const [future, setFuture] = useState(false);
  const [retry, setRetry] = useState(0);
  const { catalog, clear } = useRadarFrames(future, retry);
  const [selected, setSelected] = useState<number>();
  const [frame, setFrame] = useState<{ time: number; source: string; url: string; run?: number; echoes?: boolean }>();
  const [playing, setPlaying] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [mapError, setMapError] = useState(false);
  const area = `&zoom=${zoom}&view=${expanded ? 'portrait' : 'wide'}`;
  const run = catalog?.status === 'ready' ? catalog.run : undefined;
  const source = radarUrl + (future ? `prediction&run=${run}` : 'image') + area;
  const frames = catalog?.status === 'ready' ? catalog.frames : undefined;
  const target = selected && frames?.includes(selected) ? selected : future ? frames?.[0] : frames?.at(-1);
  const displayed = frame?.source === source && frames?.includes(frame.time) &&
    (frame.time === target || playing) ? frame.time : undefined;
  const scrub = !playing && selected !== undefined;

  useEffect(() => () => {
    if (frame?.url.startsWith('blob:')) URL.revokeObjectURL(frame.url);
  }, [frame]);

  useEffect(() => {
    if (target === undefined) return;
    const controller = new AbortController();
    const image = new Image();
    async function load(time: number, retry: boolean) {
      let url = source + '&time=' + time;
      let modelRun: number | undefined;
      try {
        if (future) {
          const response = await fetch(url, { signal: controller.signal });
          if (!response.ok) throw Error('Forecast frame unavailable');
          modelRun = Number(response.headers.get('X-Forecast-Run')) || undefined;
          const blob = await response.blob();
          if (controller.signal.aborted) return;
          url = URL.createObjectURL(blob);
        }
        image.src = url;
        await image.decode();
        if (controller.signal.aborted) {
          if (future) URL.revokeObjectURL(url);
          return;
        }
        setFrame({ time, source, url, run: modelRun, echoes: future ? undefined : hasRadarEchoes(image) });
        setImageError(false);
      } catch {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
        if (controller.signal.aborted) return;
        if (future && retry) timer = setTimeout(() => void load(time, false), 1500);
        else {
          setImageError(true);
          setPlaying(false);
        }
      }
    }
    // Wait for the thumb to settle before requesting a frame.
    let timer = setTimeout(() => void load(target, true), scrub ? 150 : 0);
    return () => { controller.abort(); clearTimeout(timer); image.removeAttribute('src'); };
  }, [retry, target, source, scrub, future]);

  useEffect(() => {
    if (!playing || !frames?.length || displayed === undefined || displayed !== target) return;
    const index = frames.indexOf(displayed);
    const timer = setTimeout(() => setSelected(frames[(index + 1) % frames.length]), index === frames.length - 1 ? 1000 : 450);
    return () => clearTimeout(timer);
  }, [displayed, frames, playing, target]);

  function switchPeriod(next: boolean, time?: number) {
    if (next !== future) clear();
    setFuture(next);
    setSelected(time);
    setPlaying(false);
    setImageError(false);
  }

  function changeView(full: boolean) {
    setMapError(false);
    setImageError(false);
    expand(full);
  }
  const latest = frames?.at(-1);
  const stale = !future && latest !== undefined && now - latest > 15 * 60_000;
  const date = new Intl.DateTimeFormat(preferences.locale, { timeZone: preferences.timeZone, weekday: 'short' });
  const clock = (time: number) => formatTime(new Date(time), preferences);
  const timestamp = (time: number) => date.format(time) === date.format(now) ? clock(time) : `${date.format(time)} ${clock(time)}`;
  const upcoming = outlook?.filter(step => step.time > now && step.time <= now + 12 * 60 * 60_000);
  const arrival = upcoming?.find(step => wet(step.condition));
  const supported = catalog?.status !== 'unavailable';
  const shownTime = displayed ?? target;
  const playable = frames !== undefined && frames.length > 1;
  const showArrival = arrival && !wet(current);
  const dry = !arrival && upcoming?.length === 48 && !wet(current);
  const localCredit = showArrival || dry ? ' · Local forecast by Open-Meteo' : '';
  const content = <>
    {supported && <div className="weather-station-heading">
      <div className="weather-hourly-metrics" role="group" aria-label="Radar timeline">
        <Button variant="quiet" aria-pressed={!future} onClick={() => switchPeriod(false)}>Past hour</Button>
        <Button variant="quiet" aria-pressed={future} onClick={() => switchPeriod(true)}>Next 12 hours</Button>
      </div>
      <div className="weather-hourly-metrics" role="group" aria-label="Radar area">
        {['local', 'regional'].map(scope => <Button key={scope} variant="quiet" aria-pressed={zoom === scope}
          onClick={() => {
            if (zoom === scope) return;
            setZoom(scope); setMapError(false); setImageError(false);
          }}>{scope === 'local' ? 'Local' : 'Regional'}</Button>)}
      </div>
    </div>}
    {supported && showArrival && <Button variant="soft" className="weather-arrival"
      onClick={() => switchPeriod(true, arrival.time)}>
      {weatherConditions[arrival.condition].label} possible here around {timestamp(arrival.time)}
      <ChevronRight size={18} aria-hidden="true" />
    </Button>}
    {supported && dry &&
      <p>Local forecast · No precipitation expected in the next 12 hours.</p>}
    {supported ? <>
      <div className="weather-radar-map" role="group" aria-busy={!catalog}
        aria-label={`${future ? 'Precipitation forecast' : 'Observed radar'} near ${location || 'the forecast location'}`}>
        {!catalog && <Skeleton label="Loading radar" />}
        {catalog?.status === 'offline' && <p role="status">
          {future ? 'Precipitation forecast map currently unavailable.' : 'Radar currently unavailable.'}
        </p>}
        {frames && <>
          {!mapError && <img key={area} className="weather-basemap" src={radarUrl + 'basemap' + area} alt="" onError={() => setMapError(true)} />}
          {displayed !== undefined && <img src={frame?.url} alt="" />}
          {!mapError && <img key={'labels' + area} className="weather-basemap" src={radarUrl + 'labels' + area} alt="" />}
          <span className="weather-radar-pin">{!future && temperature ? temperature : <MapPin size={20} aria-hidden="true" />}</span>
          {(imageError || mapError || stale) && <div className="weather-radar-notices">
            {stale && <small role="status">Radar may be out of date</small>}
            {mapError && <small role="status">Radar basemap unavailable.</small>}
            {imageError && <>
              <small role="status">The selected frame is unavailable.</small>
              <Button variant="quiet" onClick={() => setRetry(count => count + 1)}>Retry frame</Button>
            </>}
          </div>}
        </>}
      </div>
      <div className="weather-radar-slot">
        <div className="weather-precipitation-key" aria-hidden={!future}>
          <span>Rain</span><span>Snow</span><span>Freezing rain</span><span>Sleet</span>
        </div>
        <div className="weather-legend" aria-hidden={future}>Weak <i /> Strong</div>
      </div>
      <div className="weather-radar-readout">
        {shownTime !== undefined && <time dateTime={new Date(shownTime).toISOString()}>
          {future ? 'Forecast' : 'Observed'} · {timestamp(shownTime)}
        </time>}
        {frames && !imageError && (displayed === undefined ? <Skeleton label="Loading radar image" rows={1} />
          : future && frame?.run ? <small>Model run · {timestamp(frame.run)}</small>
          : frame?.echoes === false ? <small>No echoes in this frame</small> : null)}
      </div>
      <div className="weather-radar-controls">
        <Button disabled={!playable} onClick={() => {
          if (playing) setPlaying(false);
          else {
            if (!future || target === latest) setSelected(frames?.[0]);
            setPlaying(true);
          }
        }}>{playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          {playing ? 'Pause' : 'Play'}
        </Button>
        <input type="range" disabled={!playable} min="0" max={playable ? frames.length - 1 : 1}
          value={target === undefined || !frames ? 0 : frames.indexOf(target)}
          aria-label={future ? 'Forecast time' : 'Radar time'} aria-valuetext={target === undefined ? undefined : timestamp(target)}
          onChange={(event) => { setPlaying(false); setImageError(false); setSelected(frames?.[Number(event.currentTarget.value)]); }} />
        <Button variant="quiet" disabled={!playable} onClick={() => switchPeriod(future)}>{future ? 'Start' : 'Latest'}</Button>
      </div>
      <div className="weather-radar-slot">
        <small aria-hidden={future}>NOAA / NWS · Natural Earth{localCredit}</small>
        <small aria-hidden={!future}>HRRR map · NOAA / Iowa State IEM · Natural Earth{localCredit}</small>
      </div>
    </> : <p role="status">Radar is available for configured locations in the contiguous United States.</p>}
  </>;
  return <Panel as="section" className="weather-station-panel weather-radar" aria-label="Radar">
    <header className="weather-station-heading"><h2>Radar</h2>
      {supported && <Button disabled={!frames} shape="circle" variant="quiet" aria-label="Expand radar" onClick={() => changeView(true)}><Expand /></Button>}
    </header>
    {expanded ? <WeatherSheet label="Radar" fullscreen onClose={() => changeView(false)}>{content}</WeatherSheet> : content}
  </Panel>;
}
