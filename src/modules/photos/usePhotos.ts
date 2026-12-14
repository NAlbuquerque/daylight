import { useEffect, useState } from 'react';
import { photosEndpoint, type PhotoLibrary } from '../../domain/photos';

export function usePhotos(interval?: number) {
  const [library, setLibrary] = useState<PhotoLibrary>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!interval) return;
    const controller = new AbortController();
    let timer: number;
    async function refresh() {
      try {
        const response = await fetch(photosEndpoint, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw new Error();
        const data: PhotoLibrary = await response.json();
        if (controller.signal.aborted) return;
        setLibrary(data);
        setError('');
      } catch {
        if (controller.signal.aborted) return;
        setError('Can’t refresh Photos. Retrying…');
      }
      timer = window.setTimeout(refresh, interval);
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [interval, revision]);

  async function setRemoved(id: string, removed: boolean) {
    setPending(true);
    try {
      const response = await fetch(photosEndpoint + '/' + id, {
        method: removed ? 'DELETE' : 'PUT', signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return false;
      setRevision(value => value + 1);
      return true;
    } catch {
      return false;
    } finally {
      setPending(false);
    }
  }

  return { library, error, pending, setRemoved };
}
