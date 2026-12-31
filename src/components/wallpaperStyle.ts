import type { CSSProperties } from 'react';
import { photosEndpoint } from '../domain/photos';
import type { Wallpaper } from '../domain/wallAppearance';

export function wallpaperStyle({ photoId, dimming, opacity }: Wallpaper): CSSProperties {
  const shade = `rgb(0 0 0 / ${dimming}%)`;
  return {
    backgroundImage: `linear-gradient(${shade}, ${shade}), url("${photosEndpoint}/${photoId}")`,
    '--glass-opacity': `${opacity}%`,
  } as CSSProperties;
}
