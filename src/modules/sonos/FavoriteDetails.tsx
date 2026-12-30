import { ListEnd, Play, X } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { PlaybackSource } from './PlaybackSource';
import type { SonosFavorite } from './types';

export function FavoriteDetails({ favorite, pending, close, choose }: {
  favorite: SonosFavorite;
  pending: boolean;
  close: () => void;
  choose: (action: 'play' | 'append') => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const { title, kind, creator, album, genre, year, description, service, queueable } = favorite;
  const details = [...new Set([creator, album, genre, year])]
    .filter(value => value && value !== title && value !== service && value !== kind).join(' · ');

  useLayoutEffect(() => {
    const panel = card.current!;
    const cover = panel.previousElementSibling!.querySelector('.sonos-favorite-sleeve')!;
    const gallery = panel.closest('.sonos-favorites-gallery')!;
    panel.showPopover?.();
    const place = () => {
      const bounds = cover.getBoundingClientRect();
      const viewport = gallery.getBoundingClientRect();
      // Aim at the visible part of a partially scrolled cover.
      const center = (Math.max(bounds.left, viewport.left) + Math.min(bounds.right, viewport.right)) / 2;
      const width = panel.offsetWidth;
      const left = Math.max(16, Math.min(center - width / 2, window.innerWidth - width - 16));
      const below = bounds.top < panel.offsetHeight + 32 && window.innerHeight - bounds.bottom > bounds.top;
      panel.dataset.side = below ? 'below' : 'above';
      panel.style.setProperty('--pointer-x', Math.max(32, Math.min(center - left, width - 32)) + 'px');
      panel.style.left = left + 'px';
      panel.style.top = (below ? bounds.bottom + 16 : Math.max(16, bounds.top - panel.offsetHeight - 16)) + 'px';
    };
    place();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(place);
    observer?.observe(panel);
    observer?.observe(cover);
    window.addEventListener('resize', place);
    panel.focus({ preventScroll: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', place);
    };
  }, []);

  return <div ref={card} popover="manual" role="dialog" tabIndex={-1} aria-label={title} className="sonos-favorite-actions">
    <Panel surface="sheet" className="sonos-favorite-details">
      <div className="sonos-detail-copy">
        <div className="sonos-detail-source">
          {kind && <strong>{kind}</strong>}
          {service && <PlaybackSource context={{ service }} />}
        </div>
        <h3>{title}</h3>
        {details && <p>{details}</p>}
        {description && ![title, creator, service, kind, album, genre, year].includes(description) && <p>{description}</p>}
      </div>
      <Button variant="quiet" shape="circle" aria-label="Close favorite details" onClick={close}><X /></Button>
      <div className="sonos-detail-buttons">
        <Button variant="primary" aria-label={`Play ${title}`} disabled={pending} onClick={() => choose('play')}>
          <Play aria-hidden="true" /> Play
        </Button>
        {queueable && <Button variant="soft" aria-label="Add to end of queue" disabled={pending} onClick={() => choose('append')}>
          <ListEnd aria-hidden="true" /> Add to queue
        </Button>}
      </div>
    </Panel>
  </div>;
}
