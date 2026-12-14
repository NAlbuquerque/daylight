import { useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { photoBytes, photoLimit, photosEndpoint } from '../../domain/photos';
import { acceptedPhotos, preparePhoto } from '../../lib/preparePhoto';
import { Button } from '../../ui/Controls';
import './photos.css';

export function PhotoUpload({ uploadKey, compact }: { uploadKey?: string; compact?: boolean }) {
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
          headers: uploadKey ? { 'X-Upload-Key': uploadKey } : {},
        });
        if (response.status === 401) {
          message = 'Scan the code on the wall again or unlock the phone console.';
          break;
        }
        if (response.status === 409) {
          message = `Remove a photo from the board before adding more. It holds up to ${photoLimit} active photos.`;
          break;
        }
        if (!response.ok) throw new Error();
        saved++;
      } catch {
        message = 'Check the connection and try the missing photos again.';
      }
    }
    setStatus(`Added ${saved} of ${files.length} to Photos. ${message}`);
    setBusy(false);
  }

  return <div className="photo-upload">
    {!compact && <p>Select one or more images to show on the wall.</p>}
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

export function UploadPage() {
  return <main className="photo-upload-page">
    <div><h1>Photos</h1><PhotoUpload uploadKey={window.location.hash.slice(1)} /></div>
  </main>;
}
