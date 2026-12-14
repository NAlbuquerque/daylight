import { useEffect, useState } from 'react';
import coast from '../assets/screen-saver/coast.jpg';
import dunes from '../assets/screen-saver/dunes.jpg';
import forest from '../assets/screen-saver/forest.jpg';
import mountains from '../assets/screen-saver/mountains.jpg';
import waterfall from '../assets/screen-saver/waterfall.jpg';
import wildflowers from '../assets/screen-saver/wildflowers.jpg';
import {
  boardSelection, isScreenSaverSettings, missingBoardPreset, maxScreenSaverPhotoBytes, maxScreenSaverPhotos, screenSaverDelays,
  screenSaverEndpoint, screenSaverPhotoUrl, type ScreenSaverSettings as Settings,
} from '../domain/screenSaver';
import { isRegionalPreferences, type RegionalPreferences } from '../domain/dashboard';
import { isBoardSettings, type BoardSettings } from '../modules/letter-board/message';
import { Button, Input, Select } from '../ui/Controls';
import { SettingChoices } from '../ui/SettingChoices';
import { WallScreenSaver } from './WallScreenSaver';
import type { AdminControls } from './useAdminAccess';
import './screen-saver.css';

type Snapshot = { settings: Settings; board: BoardSettings; preferences: RegionalPreferences; revision: number };
type Draft = Pick<Settings, 'enabled' | 'delayMinutes' | 'style' | 'boardSource'> & { photos: string[]; showClock: boolean; shufflePhotos: boolean };
const samplePhotos = [
  { url: coast, name: 'coast.jpg' }, { url: forest, name: 'forest.jpg' }, { url: mountains, name: 'mountains.jpg' },
  { url: dunes, name: 'dunes.jpg' }, { url: waterfall, name: 'waterfall.jpg' }, { url: wildflowers, name: 'wildflowers.jpg' },
];
const acceptedPhotos = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';

function readSnapshot(value: Snapshot): Snapshot {
  if (!isScreenSaverSettings(value?.settings) || !Number.isSafeInteger(value.revision)
    || !isRegionalPreferences(value.preferences)
    || !isBoardSettings(value.board)) {
    throw new Error('Screen saver settings are unavailable.');
  }
  return value;
}

function toDraft({ settings: { enabled, delayMinutes, style, photoIds, boardSource, showClock, shufflePhotos } }: Snapshot): Draft {
  return { enabled, delayMinutes, style, boardSource: boardSource ?? 'current', photos: photoIds, showClock: showClock ?? false, shufflePhotos: shufflePhotos ?? false };
}

function sameChoices(a: Draft | Settings, b: Settings) {
  return a.enabled === b.enabled && a.delayMinutes === b.delayMinutes && a.style === b.style
    && JSON.stringify(a.boardSource ?? 'current') === JSON.stringify(b.boardSource ?? 'current')
    && (a.showClock ?? false) === (b.showClock ?? false)
    && (a.shufflePhotos ?? false) === (b.shufflePhotos ?? false);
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

export function ScreenSaverSettings({ admin }: { admin: AdminControls }) {
  const [saved, setSaved] = useState<Snapshot>();
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState('');
  const [locked, setLocked] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);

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
  const dirty = !sameChoices(draft, settings)
    || draft.photos.length !== settings.photoIds.length || draft.photos.some((photo, index) => photo !== settings.photoIds[index]);
  const working = busy || preparing || uploading;
  const emptyPhotos = draft.style === 'photos' && draft.photos.length === 0;
  const needsPhotos = draft.enabled && emptyPhotos;
  const presets = board.presets ?? [];
  const selection = boardSelection(board, draft.boardSource);
  const needsPreset = draft.style === 'letter-board' && selection !== undefined && !selection.presetIds.length;
  const canApply = dirty && !working && !needsPhotos && !needsPreset;

  function change(changes: Partial<Draft>) {
    setDraft((current) => current && { ...current, ...changes });
    setStatus('');
  }

  async function uploadPhotos(photos: File[], warning = '') {
    setUploading(true);
    setStatus('');
    try {
      const body = new FormData();
      for (const photo of photos) body.append('photo', photo);
      const response = await fetch(screenSaverEndpoint, {
        method: 'POST', body, signal: AbortSignal.timeout(60_000),
      });
      if (response.status === 401) { admin.authorize(() => void uploadPhotos(photos, warning), true); return; }
      const result = await response.json();
      if (!response.ok && response.status !== 409) throw new Error(result.error || 'Could not upload photos to the Pi.');
      const next = readSnapshot(response.ok ? result : result.latest);
      const choicesChanged = !sameChoices(settings, next.settings) || missingBoardPreset(next.board, draft?.boardSource);
      setSaved(next);
      setDraft((current) => {
        if (!current || choicesChanged) return toDraft(next);
        const removed = settings.photoIds.filter((id) => !current.photos.includes(id));
        return { ...current, photos: next.settings.photoIds.filter((id) => !removed.includes(id)) };
      });
      const message = response.ok ? 'Photos uploaded to the Pi.' : result.error;
      const conflict = choicesChanged ? ' Screen saver settings changed on another screen. The latest choices are shown.' : '';
      setStatus([message + conflict, warning].filter(Boolean).join(' '));
    } catch {
      setStatus('Could not confirm the photo upload. Reopen these settings to check the Pi’s library.');
    } finally {
      setUploading(false);
    }
  }

  async function addPhotos(files: File[]) {
    if (!draft || files.length === 0) return;
    const available = maxScreenSaverPhotos - settings.photoIds.length;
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
      const messages = [];
      if (failures) messages.push(`${failures} photo(s) could not be prepared. Choose JPEG, PNG, WebP, or HEIC/HEIF files under 30 MB.`);
      if (files.length > available) messages.push(`The library holds up to ${maxScreenSaverPhotos} photos.`);
      const warning = messages.join(' ');
      if (prepared.length) admin.authorize(() => void uploadPhotos(prepared, warning));
      else setStatus(warning);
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
      admin.authorize(() => void uploadPhotos(photos));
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
        if (JSON.stringify(latest.settings) !== JSON.stringify(settings) || missingBoardPreset(latest.board, draft?.boardSource)) {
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
    if (!canApply) return;
    const { photos, ...choices } = draft;
    const form = new FormData();
    form.set('revision', String(revision));
    form.set('settings', JSON.stringify(choices));
    for (const photo of photos) form.append('photo', photo);
    admin.authorize(() => void save(form));
  }}>
    <fieldset disabled={working}>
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
        <Select value={draft.style} onChange={(event) => change({
          style: event.currentTarget.value === 'photos' ? 'photos' : 'letter-board',
          boardSource: needsPreset ? 'current' : draft.boardSource,
        })}>
          <option value="letter-board">Letter Board</option>
          <option value="photos">Photos</option>
        </Select>
      </label>
      {draft.style === 'letter-board' && <>
        <SettingChoices label="Letter Board" value={selection ? 'presets' : 'current'}
          options={[{ value: 'current', label: 'Current' }, { value: 'presets', label: 'Select presets' }] as const}
          onChange={(mode) => change({ boardSource: mode === 'current' ? 'current'
            : selection ?? boardSelection(board, settings.boardSource) ?? { presetIds: [], randomize: false } })} />
        {selection && (presets.length ? <>
          <div className="screen-saver-presets" role="group" aria-label="Saved boards">
            {presets.map(({ id, name, board: design }) => {
              const checked = selection.presetIds.includes(id);
              return <label key={id} className="screen-saver-toggle">
                <input type="checkbox" checked={checked} aria-label={name} onChange={() => {
                  const presetIds = presets.filter((preset) => preset.id === id ? !checked : selection.presetIds.includes(preset.id))
                    .map((preset) => preset.id);
                  change({ boardSource: { ...selection, presetIds } });
                }} />
                <span>{name}<small>{design.message.trim().replace(/\n/g, ' · ') || 'Blank board'}</small></span>
              </label>;
            })}
          </div>
          <label className="screen-saver-toggle">
            <input type="checkbox" role="switch" checked={selection.randomize}
              onChange={(event) => change({ boardSource: { ...selection, randomize: event.currentTarget.checked } })} />
            Randomize on each start
          </label>
          <small role="status">{needsPreset ? 'Select at least one preset.'
            : selection.presetIds.length === 1 ? 'The selected board will appear every time.'
              : selection.randomize ? 'Each start picks one of the selected boards at random.'
                : 'Each start shows the next selected board in the order above.'}</small>
        </> : <small>Use Save a copy in Letter Board, then tap Done and Apply to add a preset.</small>)}
      </>}
      {draft.style === 'photos' && <>
        <label className="screen-saver-toggle">
          <input type="checkbox" role="switch" checked={draft.showClock}
            onChange={(event) => change({ showClock: event.currentTarget.checked })} />
          Show clock and date
        </label>
        <label className="screen-saver-toggle">
          <input type="checkbox" role="switch" checked={draft.shufflePhotos}
            onChange={(event) => change({ shufflePhotos: event.currentTarget.checked })} />
          Shuffle photos
        </label>
        <label>Upload photos to the Pi
          <Input type="file" accept={acceptedPhotos} multiple disabled={settings.photoIds.length >= maxScreenSaverPhotos}
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = '';
              void addPhotos(files);
            }} />
        </label>
        {settings.photoIds.length === 0 && <Button className="screen-saver-sample" onClick={() => void addSamplePhotos()}>
          Add sample photos
        </Button>}
        <small>{draft.photos.length} of {maxScreenSaverPhotos} photos</small>
        {draft.photos.length > 0 && <ul className="screen-saver-library" aria-label="Screen saver photos">
          {draft.photos.map((photo, index) => <li key={photo}>
            <img src={screenSaverPhotoUrl(photo)} alt="" loading="lazy" />
            <Button variant="quiet" aria-label={`Remove photo ${index + 1}`}
              onClick={() => change({ photos: draft.photos.filter((_, position) => position !== index) })}>Remove</Button>
          </li>)}
        </ul>}
      </>}
    </fieldset>
    <div className="screen-saver-settings-actions">
      <Button disabled={working || emptyPhotos || needsPreset} onClick={() => setPreviewOpen(true)}>Preview Screen Saver</Button>
      <Button variant="primary" type="submit" disabled={!canApply}>{busy ? 'Applying…' : 'Apply'}</Button>
    </div>
    {(preparing || uploading || needsPhotos || status) && <p role="status">
      {preparing ? 'Preparing photos…' : uploading ? 'Uploading photos to the Pi…'
        : status || 'Upload a photo to enable the Photos screen saver.'}
    </p>}
  </form>
  {previewOpen && <WallScreenSaver preview style={draft.style} boardSource={draft.boardSource} board={board} photoSources={draft.photos.map(screenSaverPhotoUrl)}
    shufflePhotos={draft.shufflePhotos} clockPreferences={draft.showClock ? preferences : undefined} dismiss={() => setPreviewOpen(false)} />}
  </>;
}
