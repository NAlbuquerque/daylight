import { useEffect, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { awards, photoBytes, photosEndpoint } from '../../domain/photos';
import { acceptedPhotos, preparePhoto } from '../../lib/preparePhoto';
import { Button, Input, Select } from '../../ui/Controls';
import './photos.css';
import './party.css';

export function PhotoUpload({ uploadKey, compact }: { uploadKey?: string; compact?: boolean }) {
  const party = uploadKey?.startsWith('party-');
  const [note, setNote] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  async function upload(files: File[]) {
    if (busy || !files.length) return;
    setBusy(true);
    let saved = 0;
    let message = '';
    for (const [index, file] of files.entries()) {
      setStatus(`Adding ${index + 1} of ${files.length}…`);
      try {
        const body = await preparePhoto(file, 2560, photoBytes);
        const response = await fetch(photosEndpoint, {
          method: 'POST', body, signal: AbortSignal.timeout(60000),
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
      } catch {
        message = 'Check the connection and try the missing photos again.';
      }
    }
    setStatus(`Added ${saved} of ${files.length} to ${party ? 'the party wall' : 'Photos'}. ${message}`);
    if (saved === files.length) setNote('');
    setBusy(false);
  }

  return <div className="photo-upload">
    {!compact && <p>{party ? 'Take a photo or pick a favorite. Everyone will see it on the wall, and the host keeps a copy.' : 'Select one or more images to show on the wall.'}</p>}
    {party && <label>Guestbook message (optional)
      <Input value={note} maxLength={80} disabled={busy} onChange={event => setNote(event.target.value)} />
    </label>}
    <input hidden type="file" accept={acceptedPhotos} multiple ref={input} onChange={event => {
      const files = Array.from(event.currentTarget.files ?? []);
      event.currentTarget.value = '';
      void upload(files);
    }} />
    <Button variant="primary" disabled={busy} onClick={() => input.current?.click()}>
      <ImagePlus aria-hidden="true" /> Choose photos
    </Button>
    {!compact && <small>JPEG, PNG, WebP or HEIC · Up to 30 MB each</small>}
    {status && <p role="status">{status}</p>}
  </div>;
}

export function PartyAlbum() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(photosEndpoint, { signal: controller.signal })
      .then(response => response.ok && response.json())
      .then(data => setAvailable(!!data?.hasPartyAlbum))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return available && <a href={photosEndpoint + '/party.zip'} download>Download latest party album</a>;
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
    <h2>Photo awards</h2>
    <Select name="award" aria-label="Award">{awards.map(name => <option key={name}>{name}</option>)}</Select>
    <Input name="entry" aria-label="Photo number" placeholder="Photo # on the wall" type="number" inputMode="numeric" min="1" required />
    <Button type="submit" disabled={busy}>Vote</Button>
    <small>Vote again to change your pick in each category.</small>
    <span role="status">{status}</span>
  </form>;
}

export function UploadPage() {
  const key = window.location.hash.slice(1);
  const party = key.startsWith('party-');
  return <main className={party ? 'photo-upload-page party-upload' : 'photo-upload-page'}>
    <div><h1>{party ? 'Party photos' : 'Photos'}</h1><PhotoUpload uploadKey={key} />
      {party && <Ballot token={key} />}
    </div>
  </main>;
}
