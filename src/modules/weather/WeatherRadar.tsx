import { Skeleton } from '../../ui/Skeleton';
import { MapPin, Pause, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatTime } from '../../lib/format';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';

const radarUrl = '/api/weather?radar=';
const frameUrl = (time: number) => `${radarUrl}image&time=${time}`;
type RadarFrames = { status: 'ready'; frames: number[] } | { status: 'offline' | 'unavailable' };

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

export function WeatherRadar({ enabled, location, preferences }: { enabled: boolean; location?: string; preferences: RegionalPreferences }) {
  const [catalog, setCatalog] = useState<RadarFrames>();
  const [selected, setSelected] = useState<number>();
  const [frame, setFrame] = useState<{ time: number; echoes?: boolean }>();
  const displayed = frame?.time;
  const [playing, setPlaying] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [retry, setRetry] = useState(0);
  const frames = catalog?.status === 'ready' ? catalog.frames : undefined;
  const target = selected && frames?.includes(selected) ? selected : frames?.at(-1);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      let next: RadarFrames = { status: 'offline' };
      try {
        const response = await fetch(radarUrl + 'frames', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(7000)]),
        });
        if (response.ok) next = await response.json() as RadarFrames;
      } catch { /* The panel supplies an unavailable state. */ }
      if (controller.signal.aborted) return;
      setCatalog(next);
      timer = setTimeout(refresh, next.status === 'offline' ? 60_000 : 5 * 60_000);
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || target === undefined) return;
    let active = true;
    const image = new Image();
    image.src = frameUrl(target);
    void image.decode().then(() => {
      if (active) {
        setFrame({ time: target, echoes: hasRadarEchoes(image) });
        setImageError(false);
      }
    }, () => {
      if (active) {
        setImageError(true);
        setPlaying(false);
      }
    });
    return () => { active = false; };
  }, [enabled, retry, target]);

  useEffect(() => {
    if (!enabled || !playing || !frames?.length || displayed === undefined || displayed !== target) return;
    const index = frames.indexOf(displayed);
    const timer = setTimeout(() => setSelected(frames[(index + 1) % frames.length]), index === frames.length - 1 ? 1000 : 450);
    return () => clearTimeout(timer);
  }, [enabled, displayed, frames, playing, target]);

  if (!enabled) return null;
  return <Panel as="section" className="weather-station-panel weather-radar" aria-labelledby="weather-radar-heading">
    <header className="weather-station-heading">
      <h2 id="weather-radar-heading">Local radar</h2>
      {displayed !== undefined && catalog?.status === 'ready' &&
        <time dateTime={new Date(displayed).toISOString()}>{formatTime(new Date(displayed), preferences)} radar</time>}
    </header>
    {catalog?.status === 'ready' ? <>
      <div className="weather-radar-map" role="img" aria-label={location ? `Radar centered near ${location}` : 'Radar centered near the forecast location'}>
        {!mapError && <img src={radarUrl + 'basemap'} alt="" onError={() => setMapError(true)} />}
        {displayed !== undefined && <img src={frameUrl(displayed)} alt="" />}
        <span className="weather-radar-pin"><MapPin size={27} aria-hidden="true" /></span>
      </div>
      <div className="weather-radar-readout">
        {imageError ? <div className="weather-station-heading">
          <p role="status">The selected radar frame is unavailable.</p>
          <Button variant="quiet" onClick={() => setRetry((count) => count + 1)}>Retry frame</Button>
        </div> : displayed === undefined ? <Skeleton label="Loading radar image" rows={1} />
          : frame?.echoes === false ? <p>No radar echoes in this frame.</p> : null}
        {mapError && <p role="status">Radar basemap unavailable.</p>}
      </div>
      <div className="weather-radar-controls">
        {frames && frames.length > 1 && <>
          <Button onClick={() => {
            if (playing) setPlaying(false);
            else { setSelected(frames[0]); setPlaying(true); }
          }}>{playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {playing ? 'Pause' : 'Play'}
          </Button>
          <input type="range" min="0" max={frames.length - 1} value={target === undefined ? frames.length - 1 : frames.indexOf(target)}
            aria-label="Radar time" aria-valuetext={target === undefined ? undefined : formatTime(new Date(target), preferences)}
            onChange={(event) => { setPlaying(false); setSelected(frames[Number(event.currentTarget.value)]); }} />
          <Button variant="quiet" onClick={() => { setPlaying(false); setSelected(undefined); }}>Latest</Button>
        </>}
      </div>
      <small>Radar: NOAA / National Weather Service · Basemap: USGS The National Map</small>
    </> : !catalog ? <Skeleton label="Loading local radar" /> : <p role="status">{catalog.status === 'unavailable' ? 'Local radar is available for configured locations in the contiguous United States.'
      : 'Radar currently unavailable.'}</p>}
  </Panel>;
}
