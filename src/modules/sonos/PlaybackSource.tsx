import type { SonosPlaybackContext } from './types';

export function PlaybackSource({ context }: { context?: SonosPlaybackContext }) {
  const { service, quality } = context ?? {};
  if (!service && !quality) return null;
  const name = service?.trim().toLowerCase();
  const brand = name === 'apple music' ? 'applemusic' : name === 'spotify' ? 'spotify'
    : name === 'sonos' || name?.startsWith('sonos radio') ? 'sonos' : undefined;
  return <div className="sonos-source">
    {service && <span className="sonos-service" title={service}>
      {brand && <span className="sonos-service-logo" data-brand={brand} aria-hidden="true" />}
      <span className={brand === 'sonos' ? 'sonos-service-accessible' : 'sonos-service-name'}>{service}</span>
      {brand === 'sonos' && name !== 'sonos' && <span aria-hidden="true">{service.slice(6)}</span>}
    </span>}
    {quality && <span className="sonos-quality">{quality}</span>}
  </div>;
}
