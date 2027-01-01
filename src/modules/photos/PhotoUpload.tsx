import { ShortcutPrompt } from '../../components/HomeScreenPrompt';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ImagePlus, Images, Play, Trophy } from 'lucide-react';
import { isPartyTheme, photoBytes, photosEndpoint, type PartyThemeId } from '../../domain/photos';
import { acceptedPhotos, preparePhoto } from '../../lib/preparePhoto';
import { Button, Input } from '../../ui/Controls';
import { SharedAlbum } from './PartyAlbums';
import { Ballot, type Picks } from './Ballot';
import { Fireworks } from './PartyDecor';
import { partyThemes } from './party';
import { photoRequest } from './photoRequest';
import './photos.css';
import './party.css';

type Destination = { token: string; theme: PartyThemeId | null; sharing?: boolean };

function LocalPhoto({ photo }: { photo: File }) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(photo);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  return failed ? <span>{photo.name}</span> : <img ref={ref} loading="lazy" alt={photo.name} onError={() => setFailed(true)} />;
}

function usePhotoUpload(destination?: Destination) {
  const uploadKey = destination?.token;
  const party = destination?.theme && partyThemes[destination.theme].label;
  const [selected, setSelected] = useState<File[]>([]);
  const [recent, setRecent] = useState<{ id: number; photo: File }[]>([]);
  const sequence = useRef(0);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const [note, setNote] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  async function upload(files: File[]) {
    if (busy || !files.length) return;
    if (uploadKey && uploadKey !== currentToken()) return;
    const batch = new AbortController();
    controller.current = batch;
    setBusy(true);
    let saved = 0;
    let message = '';
    for (const [index, file] of files.entries()) {
      if (batch.signal.aborted) return;
      setStatus(`Adding ${index + 1} of ${files.length}…`);
      let body: File;
      try {
        body = await preparePhoto(file, 2560, photoBytes);
      } catch {
        message = 'Choose JPEG, PNG, WebP or HEIC photos up to 30 MB each.';
        continue;
      }
      if (batch.signal.aborted) return;
      const request = photoRequest(60000, batch.signal);
      try {
        const response = await fetch(photosEndpoint, {
          method: 'POST', body, signal: request.signal,
          headers: {
            ...(uploadKey && { 'X-Upload-Key': uploadKey }),
            ...(party && { 'X-Message': encodeURIComponent(note) }),
          },
        });
        if (response.status === 401) {
          message = party ? 'The party ended or the code changed. Check the wall.' : 'Scan the code on the wall again or unlock the phone console.';
          break;
        }
        if (response.status === 507) {
          message = 'The Pi is out of storage. Free up disk space before uploading more photos.';
          break;
        }
        if (!response.ok) throw new Error();
        saved++;
        if (party) {
          const item = { id: ++sequence.current, photo: body };
          setRecent(items => [item, ...items.slice(0, 5)]);
        }
      } catch {
        message = 'Check the connection and try the missing photos again.';
      } finally {
        request.dispose();
      }
    }
    setSelected([]);
    setStatus(party && saved === files.length
      ? `Shared ${saved} ${saved === 1 ? 'photo' : 'photos'} with ${party}.`
      : `Added ${saved} of ${files.length} to ${party || 'Photos'}. ${message}`);
    if (saved === files.length) setNote('');
    setBusy(false);
  }

  const picker = <input hidden type="file" accept={acceptedPhotos} multiple ref={input} onChange={event => {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (!files.length) return;
    if (destination) {
      setStatus('');
      setSelected(files);
    } else void upload(files);
  }} />;
  function cancel() {
    setNote('');
    setSelected([]);
  }
  return { picker, choose: () => input.current?.click(), selected, cancel, share: () => upload(selected),
    busy, status, recent, note, setNote };
}

export function PhotoUpload({ destination, compact }: { destination?: Destination; compact?: boolean }) {
  const { picker, choose, selected, cancel, share, busy, status } = usePhotoUpload(destination);
  return <div className="photo-upload">
    {!compact && <p>{destination ? 'This code adds photos to the regular library. To join a party, scan the code on the live party wall.'
      : 'Select one or more images to show on the wall.'}</p>}
    {picker}
    {selected.length > 0 ? <>
      <strong>{selected.length} {selected.length === 1 ? 'photo' : 'photos'} selected</strong>
      <Button variant="primary" disabled={busy} onClick={share}>Add to regular Photos</Button>
      <Button disabled={busy} onClick={cancel}>Cancel</Button>
    </> : <Button variant="primary" disabled={busy} onClick={choose}>
      <ImagePlus aria-hidden /> Choose photos
    </Button>}
    {!compact && <small>JPEG, PNG, WebP or HEIC · Up to 30 MB each</small>}
    {status && <p role="status">{status}</p>}
  </div>;
}

function PartyGuest({ destination, party, refresh }: {
  destination: Destination; party: string; refresh: () => void;
}) {
  const [view, setView] = useState<'home' | 'vote' | 'album' | 'live'>('home');
  const [picks, setPicks] = useState<Picks>({});
  const { picker, choose, selected, cancel, share, busy, status, recent, note, setNote } = usePhotoUpload(destination);
  const review = selected.length > 0;
  useEffect(() => {
    if (view !== 'home' || review) return;
    function resume() {
      if (!document.hidden) refresh();
    }
    document.addEventListener('visibilitychange', resume);
    return () => document.removeEventListener('visibilitychange', resume);
  }, [view, review, refresh]);

  function back() {
    setView('home');
    refresh();
  }

  if (view === 'album' || view === 'live') {
    return <SharedAlbum token={destination.token} initialView={view} onBack={back} />;
  }
  return <>
    {picker}
    <header>
      <span>✦ &nbsp; Party photo wall &nbsp; ✦</span>
      <h1>{party}</h1>
    </header>
    {review ? <div className="photo-upload party-review">
      <strong>{selected.length} {selected.length === 1 ? 'photo' : 'photos'} selected</strong>
      <div className="party-preview">
        {selected.map((photo, index) => <LocalPhoto key={index} photo={photo} />)}
      </div>
      <Input aria-label="Guestbook message" placeholder="Add a message (optional)" value={note} maxLength={80}
        disabled={busy} onChange={event => setNote(event.target.value)} />
      <small>Everyone at the party can see your photos and message. The host keeps a copy and can share the album.</small>
      <Button variant="primary" aria-live="polite" disabled={busy} onClick={async () => { await share(); setView('home'); }}>
        {busy ? status : `Share with ${party}`}
      </Button>
      <Button variant="quiet" disabled={busy} onClick={cancel}>Cancel</Button>
    </div> : view === 'vote' ? <Ballot token={destination.token} picks={picks} onBack={back} onUpload={choose}
      onVote={(award, number) => setPicks(previous => ({ ...previous, [award]: number }))} />
    : <div className="photo-upload party-home">
      <Button variant="primary" onClick={() => setView('vote')}><Trophy aria-hidden /> Vote for photos</Button>
      <Button onClick={choose}><ImagePlus aria-hidden /> Upload photos</Button>
      {destination.sharing && <div className="party-links">
        <Button variant="quiet" onClick={() => setView('live')}><Play size={18} aria-hidden /> Watch live</Button>
        <Button variant="quiet" onClick={() => setView('album')}><Images size={18} aria-hidden /> Album</Button>
      </div>}
      {status && <p role="status">{status}</p>}
      {recent.length > 0 && <section className="party-recent" aria-label="Your recent photos">
        {recent.map(item => <LocalPhoto key={item.id} photo={item.photo} />)}
      </section>}
      <ShortcutPrompt scope="party" />
    </div>}
  </>;
}

function currentToken() {
  return window.location.hash.slice(1);
}

function subscribeToLink(update: () => void) {
  window.addEventListener('hashchange', update);
  window.addEventListener('pageshow', update);
  return () => {
    window.removeEventListener('hashchange', update);
    window.removeEventListener('pageshow', update);
  };
}

export function UploadPage() {
  const token = useSyncExternalStore(subscribeToLink, currentToken);
  if (new URLSearchParams(location.search).get('view') === 'album') {
    return <main className="photo-upload-page party-upload">
      <Fireworks /><div><SharedAlbum key={token} token={token} /><ShortcutPrompt scope="album" /></div>
    </main>;
  }
  return <UploadDestination key={token} token={token} />;
}

function UploadDestination({ token }: { token: string }) {
  const [destination, setDestination] = useState<Destination>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function verify() {
      const invalid = 'This link is missing or expired. Scan the current code on the wall.';
      if (!token) return setError(invalid);
      const request = photoRequest(5000, controller.signal);
      try {
        const response = await fetch(photosEndpoint + '/destination', {
          method: 'POST', headers: { 'X-Upload-Key': token },
          signal: request.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          setDestination(undefined);
          return setError(invalid);
        }
        if (!response.ok) throw new Error();
        const { theme, sharing } = await response.json();
        if (controller.signal.aborted) return;
        if (theme !== null && !isPartyTheme(theme)) return setError(invalid);
        if (theme === null && new URLSearchParams(location.search).has('party')) return setError(invalid);
        setDestination({ token, theme, sharing: sharing === true });
      } catch {
        if (!controller.signal.aborted) setError('Couldn’t confirm the destination. Check your Wi-Fi and try again.');
      } finally {
        request.dispose();
      }
    }
    void verify();
    return () => controller.abort();
  }, [token, retry]);

  const party = destination?.theme && partyThemes[destination.theme].label;
  const refresh = () => setRetry(value => value + 1);
  return <main className={party ? 'photo-upload-page party-upload' : 'photo-upload-page'} data-theme={destination?.theme}>
    {party && <Fireworks />}
    <div>{destination && party ? <PartyGuest destination={destination} party={party} refresh={refresh} /> : destination ? <>
      <h1>Photos</h1>
      <PhotoUpload destination={destination} />
      <ShortcutPrompt scope="photos" />
    </> : error ? <>
      <p role="alert">{error}</p>
      <Button onClick={() => { setError(''); refresh(); }}>Try again</Button>
    </> : <p role="status">Checking where your photos will go…</p>}</div>
  </main>;
}
