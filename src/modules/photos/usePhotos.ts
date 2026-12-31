import { useEffect, useState } from 'react';
import { photosEndpoint, type PartyThemeId, type PhotoLibrary } from '../../domain/photos';

export function usePhotos(interval?: number | 'dashboard') {
  const [library, setLibrary] = useState<PhotoLibrary>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!interval) return;
    const controller = new AbortController();
    let timer: number;
    let tag: string | null = null;
    let live = false;
    async function refresh() {
      try {
        const response = await fetch(photosEndpoint, {
          headers: tag ? { 'If-None-Match': tag } : undefined,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (controller.signal.aborted) return;
        if (response.status !== 304) {
          if (response.status === 401 || response.status === 403) {
            setLibrary(undefined);
            tag = null;
            live = false;
          }
          if (!response.ok) throw new Error();
          const data: PhotoLibrary = await response.json();
          if (controller.signal.aborted) return;
          tag = response.headers.get('ETag');
          live = !!data.party;
          setLibrary(data);
        }
        setError('');
      } catch {
        if (controller.signal.aborted) return;
        setError('Can’t refresh Photos. Retrying…');
      }
      const delay = interval === 'dashboard' ? (live ? 2000 : 30000) : interval;
      timer = window.setTimeout(refresh, delay);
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

  async function deleteForever(target: { id: string } | { removedRevision: string }) {
    setPending(true);
    try {
      const path = 'id' in target ? '/' + target.id : '';
      const response = await fetch(photosEndpoint + '/removed' + path, {
        method: 'DELETE',
        headers: 'removedRevision' in target ? { 'X-Removed-Revision': target.removedRevision } : undefined,
      });
      if (!response.ok) return response.status === 409 ? 'Removed photos changed. Review them and try again.' : 'Couldn’t delete photos. Try again.';
      return '';
    } catch {
      return 'Check the connection and review Removed before trying again.';
    } finally {
      setRevision(value => value + 1);
      setPending(false);
    }
  }

  async function changeParty(theme: PartyThemeId | false) {
    setPending(true);
    try {
      const response = await fetch(photosEndpoint + '/party', {
        method: theme ? 'PUT' : 'DELETE',
        headers: theme ? { 'X-Party-Theme': theme } : undefined,
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error();
      setRevision(value => value + 1);
      return true;
    } catch {
      setError('Couldn’t change Party Mode. Check the connection and try again.');
      return false;
    } finally {
      setPending(false);
    }
  }

  return { library, error, pending, setRemoved, deleteForever, changeParty, refresh: () => setRevision(value => value + 1) };
}
