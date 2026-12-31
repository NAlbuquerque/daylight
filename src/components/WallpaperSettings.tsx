import { useEffect, useState } from 'react';
import { photosEndpoint } from '../domain/photos';
import { sameWallpaper, type Wallpaper } from '../domain/wallAppearance';
import { Button } from '../ui/Controls';
import { SettingChoices } from '../ui/SettingChoices';
import { wallpaperStyle } from './wallpaperStyle';

export interface WallpaperSource {
  ids?: string[];
  error: string;
  setActive: (active: boolean) => void;
}

export function WallpaperSettings({ saved, source: { ids, error, setActive }, onApply }: {
  saved?: Wallpaper;
  source: WallpaperSource;
  onApply: (value?: Wallpaper) => void;
}) {
  const [glass, setGlass] = useState(!!saved);
  const [draft, setDraft] = useState(saved);
  useEffect(() => {
    if (!glass) return;
    setActive(true);
    return () => setActive(false);
  }, [glass, setActive]);

  const available = draft && ids?.includes(draft.photoId);
  const changed = !sameWallpaper(glass ? draft : undefined, saved);
  return <div className="wallpaper-settings">
    <SettingChoices label="Dashboard background" value={glass ? 'glass' : 'default'}
      options={[{ value: 'default', label: 'Default' }, { value: 'glass', label: 'Frosted glass' }] as const}
      onChange={value => setGlass(value === 'glass')} />
    {glass && <>
      {error && <span role="status">{error}</span>}
      {!ids && !error && <span role="status">Loading Photos…</span>}
      {ids && draft && !available && <span role="status">This photo is unavailable. The dashboard uses the default background.</span>}
      {ids && (ids.length ? <div className="wallpaper-photos" role="group" aria-label="Choose a wallpaper from Photos">
        {ids.map((id, index) => <Button key={id} aria-label={`Wallpaper photo ${index + 1}`}
          aria-pressed={draft?.photoId === id} onClick={() => setDraft({ dimming: 25, opacity: 80, ...draft, photoId: id })}>
          <img alt="" loading="lazy" src={`${photosEndpoint}/${id}`} />
        </Button>)}
      </div> : <span>Add a picture in Photos to choose a wallpaper.</span>)}
      {draft && available && <div className="wallpaper-controls">
        <div className="wallpaper-sample" style={wallpaperStyle(draft)} aria-hidden="true">
          <span>12:45</span>
        </div>
        {(['dimming', 'opacity'] as const).map(key => <label key={key}>
          {key === 'dimming' ? 'Dimming' : 'Card opacity'} · {draft[key]}%
          <input aria-label={key === 'dimming' ? 'Dimming' : 'Card opacity'} type="range" min={key === 'opacity' ? 65 : 0} max={100} value={draft[key]}
            aria-valuetext={`${draft[key]}%`} onChange={event => setDraft({ ...draft, [key]: event.currentTarget.valueAsNumber })} />
        </label>)}
      </div>}
    </>}
    {changed && <div className="wallpaper-actions">
      <Button variant="primary" disabled={glass && !available} onClick={() => onApply(glass ? draft : undefined)}>Apply</Button>
      <Button onClick={() => { setGlass(!!saved); setDraft(saved); }}>Discard</Button>
    </div>}
  </div>;
}
