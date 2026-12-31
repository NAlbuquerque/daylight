import { useEffect, useState } from 'react';
import { photosEndpoint, type PartyPhoto } from '../../domain/photos';

export function AlbumPhoto({ photo, token }: { photo: Pick<PartyPhoto, 'id' | 'number'>; token?: string }) {
  const [source, setSource] = useState<string>();
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    let url: string | undefined;
    void fetch(photosEndpoint + '/shared/' + photo.id, {
      method: 'POST', headers: { 'X-Album-Key': token },
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    }).then(async response => {
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      if (!controller.signal.aborted) {
        url = URL.createObjectURL(blob);
        setSource(url);
      }
    }).catch(() => { if (!controller.signal.aborted) setSource(''); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [photo.id, token]);
  if (token && !source) return <span>{source === '' ? 'Unavailable' : 'Loading…'}</span>;
  return <img loading="lazy" src={token ? source : photosEndpoint + '/' + photo.id} alt={`Photo #${photo.number}`} />;
}
