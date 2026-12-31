import { useEffect, useState } from 'react';

// Only arrivals after the initial snapshot are featured. Preserve batch order
// across vote refreshes and drop removed photos before their turn.
export function usePartyUpload(photos: readonly { id: string }[], mode: 'playing' | 'paused' | 'hidden') {
  const [previous, setPrevious] = useState(photos);
  const [queue, setQueue] = useState<string[]>([]);
  if (mode === 'hidden') {
    if (previous !== photos) setPrevious(photos);
    if (queue.length) setQueue([]);
  } else if (previous !== photos) {
    setPrevious(photos);
    const known = new Set(previous.map(photo => photo.id));
    const active = new Set(photos.map(photo => photo.id));
    const added = photos.filter(photo => !known.has(photo.id)).map(photo => photo.id);
    setQueue([...queue.filter(id => active.has(id)), ...added]);
  }
  const featured = mode === 'playing' ? queue[0] : undefined;
  useEffect(() => {
    if (!featured) return;
    const timer = setTimeout(() => setQueue(items => items.slice(1)), 6000);
    return () => clearTimeout(timer);
  }, [featured]);
  return featured;
}
