import { useEffect, useRef, useState } from 'react';
import coast from '../assets/screen-saver/coast.jpg';
import forest from '../assets/screen-saver/forest.jpg';
import mountains from '../assets/screen-saver/mountains.jpg';
import {
  isScreenSaverSettings, maxScreenSaverPhotoBytes, maxScreenSaverPhotos, screenSaverDelays,
  screenSaverEndpoint, screenSaverPhotoUrl, type ScreenSaverSettings as Settings,
} from '../domain/screenSaver';
import { isRegionalPreferences, type RegionalPreferences } from '../domain/dashboard';
import { isBoardAppearance, isBoardMessage, type BoardSettings } from '../modules/letter-board/message';
import { Button, Input, Select } from '../ui/Controls';
import { WallScreenSaver } from './WallScreenSaver';
import type { AdminControls } from './useAdminAccess';
import './screen-saver.css';

type Snapshot = { settings: Settings; board: BoardSettings; preferences: RegionalPreferences; revision: number };
type Draft = Pick<Settings, 'enabled' | 'delayMinutes' | 'style'> & { photos: (string | File)[]; showClock: boolean };
const samplePhotos = [{ url: coast, name: 'coast.jpg' }, { url: forest, name: 'forest.jpg' }, { url: mountains, name: 'mountains.jpg' }];
const acceptedPhotos = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';

function readSnapshot(value: Snapshot): Snapshot {
  if (!isScreenSaverSettings(value?.settings) || !Number.isSafeInteger(value.revision)
    || !isRegionalPreferences(value.preferences)
    || !value.board || !isBoardMessage(value.board.message) || !isBoardAppearance(value.board)) {
    throw new Error('Screen saver settings are unavailable.');
  }
  return value;
}

function toDraft({ settings: { enabled, delayMinutes, style, photoIds, showClock } }: Snapshot): Draft {
  return { enabled, delayMinutes, style, photos: photoIds, showClock: showClock ?? false };
}

async function preparePhoto(file: File) {
  if (file.size > 30 * 1024 * 1024) throw new Error('Choose photos under 30 MB.');
  const image = await createImageBitmap(file).catch(async (error: unknown) => {
    if (!/^image\/hei[cf](?:-sequence)?$/i.test(file.type) && !/\.hei[cf]$/i.test(file.name)) throw error;
    const { heicTo } = await import('heic-to/csp');
    return heicTo({ blob: file, type: 'bitmap' });
  });
  const canvas = document.createElement('canvas');
  try {
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Photo processing is unavailable.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.65]) {
      const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (jpeg && jpeg.size <= maxScreenSaverPhotoBytes) {
        const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
        return new File([jpeg], name, { type: 'image/jpeg' });
      }
    }
    throw new Error('A photo could not be resized.');
  } finally {
    image.close();
  }
}

function PhotoThumbnail({ photo }: { photo: string | File }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (typeof photo === 'string') return;
    const url = URL.createObjectURL(photo);
    if (image.current) image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  return <img ref={image} src={typeof photo === 'string' ? screenSaverPhotoUrl(photo) : undefined} alt="" loading="lazy" />;
}

export function ScreenSaverSettings({ admin }: { admin: AdminControls }) {
  const [saved, setSaved] = useState<Snapshot>();
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [status, setStatus] = useState('');
  const [locked, setLocked] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [previewSources, setPreviewSources] = useState<string[]>();

  useEffect(() => () => {
    for (const source of previewSources ?? []) {
      if (source.startsWith('blob:')) URL.revokeObjectURL(source);
    }
  }, [previewSources]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(screenSaverEndpoint, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (controller.signal.aborted) return;
        if (response.status === 401) { setLocked(true); return; }
        if (!response.ok) throw new Error('Screen saver settings are unavailable.');
        const next = readSnapshot(await response.json());
        if (controller.signal.aborted) return;
        setSaved(next);
        setDraft(toDraft(next));
      } catch {
        if (!controller.signal.aborted) setStatus('Screen saver settings are unavailable. Reopen these settings to try again.');
      }
    }
    void load();
    return () => controller.abort();
  }, [loadAttempt]);

  if (locked) return <Button onClick={() => admin.authorize(() => {
    setLocked(false);
    setLoadAttempt((attempt) => attempt + 1);
  }, true)}>Unlock screen saver settings</Button>;
  if (!saved || !draft) return <p role="status">{status || 'Loading screen saver settings…'}</p>;
  const { settings, board, preferences, revision } = saved;
  const dirty = draft.enabled !== settings.enabled || draft.style !== settings.style || draft.delayMinutes !== settings.delayMinutes
    || draft.showClock !== (settings.showClock ?? false)
    || draft.photos.length !== settings.photoIds.length || draft.photos.some((photo, index) => photo !== settings.photoIds[index]);
  const emptyPhotos = draft.style === 'photos' && draft.photos.length === 0;
  const needsPhotos = draft.enabled && emptyPhotos;

  function change(changes: Partial<Draft>) {
    setDraft((current) => current && { ...current, ...changes });
    setStatus('');
  }

  async function addPhotos(files: File[]) {
    if (!draft || files.length === 0) return;
    const available = maxScreenSaverPhotos - draft.photos.length;
    const prepared: File[] = [];
    let failures = 0;
    setPreparing(true);
    setStatus('');
    try {
      for (const file of files.slice(0, available)) {
        try {
          prepared.push(await preparePhoto(file));
        } catch {
          failures++;
        }
      }
      setDraft((current) => current && { ...current, photos: [...current.photos, ...prepared] });
      const messages = [];
      if (failures) messages.push(`${failures} photo(s) could not be prepared. Choose JPEG, PNG, WebP, or HEIC/HEIF files under 30 MB.`);
      if (files.length > available) messages.push(`The library holds up to ${maxScreenSaverPhotos} photos.`);
      setStatus(messages.join(' '));
    } finally {
      setPreparing(false);
    }
  }

  async function addSamplePhotos() {
    setPreparing(true);
    setStatus('');
    try {
      const photos = await Promise.all(samplePhotos.map(async ({ url, name }) => {
        const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
        if (!response.ok) throw new Error('Sample photo unavailable.');
        return new File([await response.blob()], name, { type: 'image/jpeg' });
      }));
      change({ photos });
    } catch {
      setStatus('Could not load the sample photos. Try again.');
    } finally {
      setPreparing(false);
    }
  }

  async function save(form: FormData) {
    setBusy(true);
    setStatus('');
    try {
      const response = await fetch(screenSaverEndpoint, {
        method: 'PUT', body: form, signal: AbortSignal.timeout(60_000),
      });
      if (response.status === 401) { admin.authorize(() => void save(form), true); return; }
      const result = await response.json();
      if (response.status === 409) {
        const latest = readSnapshot(result.latest);
        setSaved(latest);
        if (JSON.stringify(latest.settings) !== JSON.stringify(settings)) {
          setDraft(toDraft(latest));
          setStatus('Screen saver settings changed on another screen. The latest settings are shown.');
        } else {
          setStatus(result.error);
        }
        return;
      }
      if (!response.ok) throw new Error(result.error || 'Could not save screen saver settings.');
      const next = readSnapshot(result);
      setSaved(next);
      setDraft(toDraft(next));
      setStatus('Screen saver settings saved to the Pi.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save screen saver settings.');
    } finally {
      setBusy(false);
    }
  }

  return <><form className="screen-saver-settings" onSubmit={(event) => {
    event.preventDefault();
    if (!dirty || busy || preparing || needsPhotos) return;
    const { photos, ...choices } = draft;
    const form = new FormData();
    form.set('revision', String(revision));
    form.set('settings', JSON.stringify(choices));
    for (const photo of photos) form.append('photo', photo);
    admin.authorize(() => void save(form));
  }}>
    <fieldset disabled={busy || preparing}>
      <label className="screen-saver-toggle">
        <input type="checkbox" role="switch" checked={draft.enabled} onChange={(event) => change({ enabled: event.currentTarget.checked })} />
        Enable screen saver
      </label>
      <label>Start after
        <Select value={draft.delayMinutes} onChange={(event) => {
          const delayMinutes = screenSaverDelays.find((delay) => delay === Number(event.currentTarget.value));
          if (delayMinutes) change({ delayMinutes });
        }}>
          {screenSaverDelays.map((delay) => <option key={delay} value={delay}>
            {delay < 60 ? `${delay} minutes` : `${delay / 60} ${delay === 60 ? 'hour' : 'hours'}`}
          </option>)}
        </Select>
      </label>
      <label>Screen saver
        <Select value={draft.style} onChange={(event) => change({ style: event.currentTarget.value === 'photos' ? 'photos' : 'letter-board' })}>
          <option value="letter-board">Letter Board</option>
          <option value="photos">Photos</option>
        </Select>
      </label>
      {draft.style === 'photos' && <>
        <label className="screen-saver-toggle">
          <input type="checkbox" role="switch" checked={draft.showClock}
            onChange={(event) => change({ showClock: event.currentTarget.checked })} />
          Show clock and date
        </label>
        <label>Add photos
          <Input type="file" accept={acceptedPhotos} multiple disabled={draft.photos.length >= maxScreenSaverPhotos}
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = '';
              void addPhotos(files);
            }} />
        </label>
        {draft.photos.length === 0 && <Button className="screen-saver-sample" onClick={() => void addSamplePhotos()}>
          Add sample photos
        </Button>}
        <small>{draft.photos.length} of {maxScreenSaverPhotos} photos</small>
        {draft.photos.length > 0 && <ul className="screen-saver-library" aria-label="Screen saver photos">
          {draft.photos.map((photo, index) => <li key={typeof photo === 'string' ? photo : index}>
            <PhotoThumbnail photo={photo} />
            <Button variant="quiet" aria-label={`Remove photo ${index + 1}`}
              onClick={() => change({ photos: draft.photos.filter((_, position) => position !== index) })}>Remove</Button>
          </li>)}
        </ul>}
      </>}
    </fieldset>
    <div className="screen-saver-settings-actions">
      <Button disabled={busy || preparing || emptyPhotos} onClick={() => setPreviewSources(
        draft.style === 'photos'
          ? draft.photos.map((photo) => typeof photo === 'string' ? screenSaverPhotoUrl(photo) : URL.createObjectURL(photo))
          : [],
      )}>Preview Screen Saver</Button>
      <Button variant="primary" type="submit" disabled={!dirty || busy || preparing || needsPhotos}>{busy ? 'Applying…' : 'Apply'}</Button>
    </div>
    {(preparing || needsPhotos || status) && <p role="status">{preparing ? 'Preparing photos…' : status || 'Add a photo to enable the Photos screen saver.'}</p>}
  </form>
  {previewSources && <WallScreenSaver preview style={draft.style} board={board} photoSources={previewSources}
    clockPreferences={draft.showClock ? preferences : undefined} dismiss={() => setPreviewSources(undefined)} />}
  </>;
}
