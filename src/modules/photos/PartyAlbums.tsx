import { Ballot } from './Ballot';
import { createPortal } from 'react-dom';
import { PartyWall } from './PartyWall';
import { AlbumPhoto } from './AlbumPhoto';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Pause, Play, Trophy, X } from 'lucide-react';
import { photosEndpoint, type PartyAlbumSummary, type PartyPhoto, type PartyThemeId } from '../../domain/photos';
import { Button, Input, Select } from '../../ui/Controls';
import { EditPinField } from '../../components/EditPinField';
import { DialogPanel } from '../../ui/Panel';
import { partyThemes } from './party';
import { usePhotos } from './usePhotos';
import './albums.css';

type Picture = Pick<PartyPhoto, 'id' | 'number'> & Partial<Pick<PartyPhoto, 'message' | 'awards'>>;
type AlbumData = { theme: PartyThemeId; started: number; timeZone: string; live: boolean; photos: Omit<PartyPhoto, 'message'>[] };

const pageSize = 9;

function Gallery({ photos, token }: { photos: Picture[]; token?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState<number>();
  const [playing, setPlaying] = useState(false);
  const [offset, setOffset] = useState(0);
  const total = photos.length;
  const first = offset < total ? offset : 0;
  const current = index === undefined ? undefined : photos[index % total];
  function show(at: number, play: boolean) {
    setIndex(at);
    setPlaying(play);
    dialog.current?.showModal();
  }
  useEffect(() => {
    if (!playing || total < 2) return;
    const timer = setInterval(() => setIndex(i => ((i ?? 0) + 1) % total), 7000);
    return () => clearInterval(timer);
  }, [playing, total]);
  if (!total) return <p>No photos yet.</p>;
  return <>
    <div className="album-actions">
      <Button onClick={() => show(0, true)}><Play size={18} /> Slideshow</Button>
      {total > pageSize && <>
        <Button shape="circle" aria-label="Previous page" disabled={!first} onClick={() => setOffset(first - pageSize)}><ChevronLeft /></Button>
        <span>{first + 1}–{Math.min(first + pageSize, total)} of {total}</span>
        <Button shape="circle" aria-label="Next page" disabled={first + pageSize >= total} onClick={() => setOffset(first + pageSize)}><ChevronRight /></Button>
      </>}
    </div>
    <div className="party-album-grid">
      {photos.slice(first, first + pageSize).map((photo, i) =>
        <button key={photo.id} aria-label={`Open photo #${photo.number}`} onClick={() => show(first + i, false)}>
          <AlbumPhoto photo={photo} token={token} /><span>#{photo.number}</span>
        </button>)}
    </div>
    <dialog ref={dialog} aria-label="Party slideshow" className="party-slides"
      onClose={() => { setPlaying(false); setIndex(undefined); }}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft') setIndex(((index ?? 0) + total - 1) % total);
        if (event.key === 'ArrowRight') setIndex(((index ?? 0) + 1) % total);
      }}>
      {current && index !== undefined && <>
        <div className="album-frame"><AlbumPhoto key={current.id} photo={current} token={token} /></div>
        <p>{['#' + current.number, ...(current.awards ?? []), current.message].filter(Boolean).join(' · ')}</p>
        <div className="album-actions">
          <Button shape="circle" aria-label="Previous photo" onClick={() => setIndex((index + total - 1) % total)}><ChevronLeft /></Button>
          <Button shape="circle" aria-label={playing ? 'Pause slideshow' : 'Play slideshow'} onClick={() => setPlaying(!playing)}>
            {playing ? <Pause /> : <Play />}
          </Button>
          <Button shape="circle" aria-label="Next photo" onClick={() => setIndex((index + 1) % total)}><ChevronRight /></Button>
          <Button shape="circle" aria-label="Close slideshow" onClick={() => dialog.current?.close()}><X /></Button>
        </div>
      </>}
    </dialog>
  </>;
}

function DeleteAlbum({ album, refresh }: { album: PartyAlbumSummary; refresh: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState<PartyAlbumSummary>();
  const [mode, setMode] = useState('keep');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = target && target.deleteRevision !== album.deleteRevision;

  useEffect(() => {
    if (target) dialog.current?.showModal();
  }, [target]);

  async function remove() {
    if (!target?.deleteRevision || changed || busy || !pin) return;
    setBusy(true);
    setPin('');
    setError('');
    try {
      const response = await fetch(photosEndpoint + '/albums/' + target.id, {
        method: 'DELETE',
        headers: { 'X-Album-Photos': mode, 'X-Album-Revision': target.deleteRevision, 'X-Edit-Pin': pin },
      });
      if (response.ok) dialog.current?.close();
      else if (response.status === 401) setError('Check your edit PIN and make sure the console is unlocked.');
      else if (response.status === 429) setError('Too many attempts. Try again in one minute.');
      else if (response.status === 409) setError('Photos changed. Close this dialog and review the album.');
      else setError('Couldn’t delete the album. Try again.');
    } catch {
      setError('Check your connection and review the album before trying again.');
    } finally {
      setBusy(false);
      refresh();
    }
  }

  return <>
    <Button disabled={busy} onClick={() => {
      setTarget(album);
      setMode('keep');
      setError('');
    }}>Delete album</Button>
    <DialogPanel ref={dialog} className="album-delete" aria-label="Delete party album"
      onClose={() => { setPin(''); setTarget(undefined); }}>
      {target && <>
        <h2>Delete {partyThemes[target.theme].label}?</h2>
        <p>{target.started ? new Date(target.started).toLocaleString() : 'Previous party'}</p>
        <p>Both options permanently delete the album, messages and votes, and disable its guest link.</p>
        <Select aria-label="What to delete" disabled={busy} value={mode} onChange={event => setMode(event.target.value)}>
          <option value="keep">Keep photos</option>
          <option value="delete">Delete album and photos</option>
        </Select>
        <p>{mode === 'keep' ? 'Photos stay in the library or in Removed.'
          : `Permanently erase all photos in this album (${target.count + target.removedCount}), including ${target.removedCount} in Removed. You can’t undo this.`}</p>
        <EditPinField value={pin} onChange={setPin} />
        {(changed || error) && <p role="alert">{changed ? 'Photos changed. Close this dialog and review the album.' : error}</p>}
        <div className="album-actions">
          <Button onClick={() => dialog.current?.close()}>Cancel</Button>
          <Button variant="primary" disabled={busy || !pin || changed} onClick={() => void remove()}>
            {mode === 'keep' ? 'Delete album only' : 'Delete album and photos'}
          </Button>
        </div>
      </>}
    </DialogPanel>
  </>;
}

function AlbumContent({ album, livePhotos, refresh, shareOrigin }: {
  album: PartyAlbumSummary; livePhotos?: PartyPhoto[]; refresh?: () => void; shareOrigin?: string;
}) {
  const [entries, setEntries] = useState<PartyPhoto[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const endpoint = photosEndpoint + '/albums/' + album.id;
  const live = album.live ? livePhotos : undefined;
  useEffect(() => {
    if (live || !album.count) return;
    const controller = new AbortController();
    void fetch(endpoint, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) })
      .then(async response => {
        if (!response.ok) throw new Error();
        const photos = await response.json();
        if (!controller.signal.aborted) { setEntries(photos); setError(''); }
      }).catch(() => { if (!controller.signal.aborted) setError('Couldn’t load the album. Reopen it to retry.'); });
    return () => controller.abort();
  }, [endpoint, live, album]);

  async function toggleSharing() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(endpoint + '/sharing', {
        method: album.shareKey ? 'DELETE' : 'PUT', signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error();
      refresh?.();
    } catch {
      setError('Couldn’t change sharing. Check your connection and unlock the console.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    {refresh && <>
      <div className="album-actions">
        {album.count > 0 && <a href={endpoint + '.zip'} download><Download size={18} /> Download ZIP</a>}
        <Button disabled={busy} onClick={() => void toggleSharing()}>{album.shareKey ? 'Stop sharing' : 'Share with guests'}</Button>
        {album.deleteRevision && !album.live && <DeleteAlbum album={album} refresh={refresh} />}
      </div>
      {album.shareKey ? <label>Guest link · Stays open until you stop sharing
        <Input readOnly onFocus={event => event.target.select()} value={(shareOrigin ?? location.origin) + '/?view=album#' + album.shareKey} />
      </label> : <small>Private. Sharing enables Watch live and lets anyone on your network with the guest link see this album until you stop sharing.</small>}
    </>}
    {error && <p role="alert">{error}</p>}
    {!album.count ? <p>No photos yet.</p> : live || entries ? <Gallery photos={live ?? entries ?? []} /> : !error && <p>Loading photos…</p>}
  </>;
}

export function PartyAlbums({ albums, livePhotos, refresh, shareOrigin }: {
  albums: PartyAlbumSummary[]; livePhotos?: PartyPhoto[]; refresh?: () => void; shareOrigin?: string;
}) {
  const [selected, setSelected] = useState(albums[0]?.id);
  const [open, setOpen] = useState(false);
  const album = albums.find(item => item.id === selected) ?? albums[0];
  if (!album) return null;
  return <details className="party-albums" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Party albums · {albums.length}</summary>
    {open && <>
      <Select aria-label="Party album" value={album.id} onChange={event => setSelected(Number(event.target.value))}>
        {albums.map(item => <option key={item.id} value={item.id}>
          {partyThemes[item.theme].label} · {item.started ? new Date(item.started).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) : 'Previous party'} · {item.count}{item.live ? ' · Live' : ''}
        </option>)}
      </Select>
      <AlbumContent key={album.id} album={album} livePhotos={livePhotos} refresh={refresh} shareOrigin={shareOrigin} />
    </>}
  </details>;
}

export function PhonePartyAlbums() {
  const { library, error, refresh } = usePhotos(10000);
  return <>
    {error && <p role="alert">{error}</p>}
    {library?.albums && <PartyAlbums albums={library.albums} refresh={refresh} shareOrigin={library.shareOrigin} />}
  </>;
}

function LiveViewer({ data, token, close }: { data: AlbumData; token: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return createPortal(<dialog ref={dialog} className="guest-live" aria-label="Live party wall"
    onCancel={event => { event.preventDefault(); close(); }}>
    <PartyWall guest={{ token, ...data }} timeZone={data.timeZone} onEnd={close} />
  </dialog>, document.body);
}

export function SharedAlbum({ token, upload = false }: { token: string; upload?: boolean }) {
  const [view, setView] = useState<'live' | 'album' | 'vote' | 'closed'>(upload ? 'closed' : 'live');
  const [data, setData] = useState<AlbumData>();
  const [status, setStatus] = useState('Opening album…');
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    function sync() {
      setVisible(!document.hidden);
      if (document.hidden) setData(undefined);
    }
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  useEffect(() => {
    if (!visible || view === 'closed' || view === 'vote') return;
    const controller = new AbortController();
    let timer: number;
    let tag: string | null = null;
    async function load() {
      try {
        const response = await fetch(photosEndpoint + '/shared', {
          method: 'POST', headers: { 'X-Album-Key': token, ...(tag && { 'X-Album-Revision': tag }) },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (controller.signal.aborted) return;
        if (response.status === 403) {
          tag = null;
          setData(undefined);
          setStatus('Guest viewing is off or this link has expired.');
        } else if (response.status !== 204) {
          if (!response.ok) throw new Error();
          const next = await response.json();
          if (controller.signal.aborted) return;
          setData(next);
          tag = response.headers.get('ETag');
        }
      } catch {
        if (controller.signal.aborted) return;
        setData(undefined);
        tag = null;
        setStatus('Can’t reach the album. Retrying…');
      }
      timer = window.setTimeout(load, view === 'live' && tag ? 2000 : 10000);
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [token, view, visible]);

  function close() {
    setData(undefined);
    setStatus('Opening album…');
    setView(upload ? 'closed' : 'album');
  }

  return <>
    <div className="album-actions guest-actions">
      {(!data || data.live) && view !== 'live' &&
        <Button onClick={() => setView('live')}><Play size={18} /> Watch live</Button>}
      {upload && view !== 'vote' && <Button onClick={() => { setData(undefined); setView('vote'); }}>
        <Trophy size={18} aria-hidden /> Vote in the photo awards
      </Button>}
      {upload && (view === 'closed'
        ? <Button onClick={() => setView('album')}>View party album</Button>
        : <Button onClick={close}>Close</Button>)}
    </div>
    {view === 'vote' && visible && <Ballot token={token} />}
    {view !== 'closed' && view !== 'vote' && (data ? view === 'live' && data.live
      ? <LiveViewer data={data} token={token} close={close} />
      : <section className="party-albums">
          <h2>{partyThemes[data.theme].label} · {data.photos.length} photos</h2>
          <Gallery photos={data.photos} token={token} />
        </section>
      : <p role="status">{status}</p>)}
  </>;
}
