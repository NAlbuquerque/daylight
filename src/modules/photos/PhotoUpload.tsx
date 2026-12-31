import { ShortcutPrompt } from '../../components/HomeScreenPrompt';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ImagePlus } from 'lucide-react';
import { awards, isPartyTheme, photoBytes, photosEndpoint, type PartyThemeId } from '../../domain/photos';
import { acceptedPhotos, preparePhoto } from '../../lib/preparePhoto';
import { Button, Input, Select } from '../../ui/Controls';
import { SharedAlbum } from './PartyAlbums';
import { Fireworks, Confetti } from './PartyDecor';
import { partyThemes } from './party';
import './photos.css';
import './party.css';

type Destination = { token: string; theme: PartyThemeId | null };

function RecentPhoto({ photo }: { photo: File }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(photo);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  return <img ref={ref} alt="Your uploaded photo" />;
}

export function PhotoUpload({ destination, compact }: { destination?: Destination; compact?: boolean }) {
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
    setSelected([]);
    let saved = 0;
    let message = '';
    for (const [index, file] of files.entries()) {
      if (batch.signal.aborted) return;
      setStatus(`Adding ${index + 1} of ${files.length}…`);
      try {
        const body = await preparePhoto(file, 2560, photoBytes);
        const response = await fetch(photosEndpoint, {
          method: 'POST', body, signal: AbortSignal.any([batch.signal, AbortSignal.timeout(60000)]),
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
      }
    }
    setStatus(`Added ${saved} of ${files.length} to ${party || 'Photos'}. ${message}`);
    if (saved === files.length) setNote('');
    setBusy(false);
  }

  return <div className="photo-upload">
    {!compact && <p>{party ? 'Everyone at the party will see your photos and message. The host keeps a copy and can share the album with guests.'
      : destination ? 'This code adds photos to the regular library. To join a party, scan the code on the live party wall.'
      : 'Select one or more images to show on the wall.'}</p>}
    {party && <label>Guestbook message (optional)
      <Input value={note} maxLength={80} disabled={busy} onChange={event => setNote(event.target.value)} />
    </label>}
    <input hidden type="file" accept={acceptedPhotos} multiple ref={input} onChange={event => {
      const files = Array.from(event.currentTarget.files ?? []);
      event.currentTarget.value = '';
      if (destination) {
        setStatus('');
        setSelected(files);
      } else void upload(files);
    }} />
    {selected.length > 0 ? <>
      <strong>{selected.length} {selected.length === 1 ? 'photo' : 'photos'} selected</strong>
      <Button variant="primary" onClick={() => void upload(selected)}>
        {party ? `Share with ${party}` : 'Add to regular Photos'}
      </Button>
      <Button onClick={() => setSelected([])}>Cancel</Button>
    </> : <Button variant="primary" disabled={busy} onClick={() => input.current?.click()}>
      <ImagePlus aria-hidden="true" /> Choose photos
    </Button>}
    {!compact && <small>JPEG, PNG, WebP or HEIC · Up to 30 MB each</small>}
    {status && <p role="status">{status}</p>}
    {party && recent.length > 0 && <>
      <Confetti key={recent[0].id} />
      <section className="party-recent" aria-label="Your recent photos">
        <h2>Your recent photos</h2>
        <div>{recent.map(item => <RecentPhoto key={item.id} photo={item.photo} />)}</div>
      </section>
    </>}
  </div>;
}

function Ballot({ token }: { token: string }) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function vote(form: FormData) {
    setBusy(true);
    try {
      const voter = localStorage.getItem('daylight.voter') ??
        Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('daylight.voter', voter);
      const response = await fetch(photosEndpoint + '/vote', {
        method: 'POST', signal: AbortSignal.timeout(5000),
        headers: { 'X-Upload-Key': token, 'X-Voter': voter, 'X-Award': String(form.get('award')), 'X-Entry': String(form.get('entry')) },
      });
      setStatus(response.ok ? `Vote saved for #${form.get('entry')}!` : response.status === 400
        ? 'Check the photo number on the wall.' : 'Scan the party code again.');
    } catch {
      setStatus('Couldn’t vote. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={event => { event.preventDefault(); void vote(new FormData(event.currentTarget)); }}>
    <Select name="award" aria-label="Award">{awards.map(name => <option key={name}>{name}</option>)}</Select>
    <Input name="entry" aria-label="Photo number" placeholder="Photo # on the wall" type="number" inputMode="numeric" min="1" required />
    <Button variant="primary" type="submit" disabled={busy}>Vote</Button>
    <small>Vote again to change your pick in each category.</small>
    <span role="status">{status}</span>
  </form>;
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
      try {
        const response = await fetch(photosEndpoint + '/destination', {
          method: 'POST', headers: { 'X-Upload-Key': token },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (response.status === 401) return setError(invalid);
        if (!response.ok) throw new Error();
        const { theme } = await response.json();
        if (controller.signal.aborted) return;
        if (theme !== null && !isPartyTheme(theme)) return setError(invalid);
        if (theme === null && new URLSearchParams(location.search).has('party')) return setError(invalid);
        setDestination({ token, theme });
      } catch {
        if (!controller.signal.aborted) setError('Couldn’t confirm the destination. Check your Wi-Fi and try again.');
      }
    }
    void verify();
    return () => controller.abort();
  }, [token, retry]);

  const party = destination?.theme && partyThemes[destination.theme].label;
  return <main className={party ? 'photo-upload-page party-upload' : 'photo-upload-page'} data-theme={destination?.theme}>
    {party && <Fireworks />}
    <div>{destination ? <>
      {party ? <header><span>✦ &nbsp; Party photo wall &nbsp; ✦</span><h1>{party}</h1></header> : <h1>Photos</h1>}
      <PhotoUpload destination={destination} />
      {party && <SharedAlbum token={token} upload />}
      {party && <details>
        <summary>Vote in the photo awards</summary>
        <Ballot token={token} />
      </details>}
      <ShortcutPrompt scope={party ? 'party' : 'photos'} />
    </> : error ? <>
      <p role="alert">{error}</p>
      <Button onClick={() => { setError(''); setRetry(value => value + 1); }}>Try again</Button>
    </> : <p role="status">Checking where your photos will go…</p>}</div>
  </main>;
}
