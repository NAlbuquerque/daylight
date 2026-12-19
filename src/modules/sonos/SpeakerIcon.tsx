import { Speaker } from 'lucide-react';

const icons = import.meta.glob<string>('./speaker-icons/*.svg', { eager: true, import: 'default', query: '?url' });

export function SpeakerIcon({ model }: { model?: string }) {
  const name = model?.trim().toLowerCase().replace(/^sonos\s+/, '').replace(/[():\s]+/g, '-').replace(/-$/, '');
  const family = name?.replace(/-(?:(?:gen(?:eration)?-?)?\d+|ultra|sl)$/, '');
  const icon = icons[`./speaker-icons/sonos-${name}.svg`]
    ?? icons[`./speaker-icons/sonos-${name === 'play-1' ? 'one' : family}.svg`];

  return icon
    ? <span className="sonos-speaker-icon" aria-hidden="true" style={{ maskImage: `url("${icon}")` }} />
    : <Speaker className="sonos-speaker-icon" aria-hidden="true" />;
}

export function SpeakerBadge({ count }: { count: number }) {
  return (
    <span className="sonos-room-icon" aria-hidden="true">
      <Speaker size={22} />
      {count > 0 && <span className="sonos-speaker-count">{count}</span>}
    </span>
  );
}
