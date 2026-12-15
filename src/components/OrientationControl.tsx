import { useEffect, useState } from 'react';
import { displayIssues, rotationNames, rotations, type OrientationStatus, type Rotation } from '../domain/orientation';
import { Button, Select } from '../ui/Controls';
import type { AdminControls } from './useAdminAccess';

type Choice = Rotation | 'auto';

export function OrientationControl({ admin }: { admin: AdminControls }) {
  const [status, setStatus] = useState<OrientationStatus>();
  const [choice, setChoice] = useState<Choice>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const previewing = !!status?.preview;

  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch('/api/orientation', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw new Error();
        const latest = await response.json() as OrientationStatus;
        if (controller.signal.aborted) return;
        setStatus(latest);
        setOffline(false);
      } catch {
        if (!controller.signal.aborted) setOffline(true);
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, previewing ? 1000 : 3000);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [busy, previewing]);

  async function change(orientation: Choice | 'cancel') {
    if (!status || busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/orientation', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orientation, revision: status.revision, previewId: status.preview?.id }),
        signal: AbortSignal.timeout(5000),
      });
      if (response.status === 401) {
        admin.authorize(() => void change(orientation), true);
        return;
      }
      const result = await response.json();
      if (result.latest) setStatus(result.latest);
      if (!response.ok) throw new Error(result.error || 'Could not change orientation.');
      setStatus(result);
      setChoice(undefined);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not change orientation.');
    } finally {
      setBusy(false);
    }
  }

  const { display, lock, issue, preview } = status ?? {};
  const selected = choice ?? lock?.rotation ?? 'auto';
  const disabled = busy || offline || !status;
  const currentLocked = !preview && lock && lock.output === display?.output && lock.rotation === display.rotation;
  return <div className="orientation-control">
    <label>Display orientation
      <Select value={preview?.rotation ?? selected} disabled={disabled || !!preview}
        onChange={(event) => { setChoice(event.target.value as Choice); setError(''); }}>
        <option value="auto">Automatic</option>
        {rotations.map((value) => <option key={value} value={value}>{rotationNames[value]}</option>)}
      </Select>
    </label>
    <p role="status">{offline ? 'Could not reach the Pi. Retrying…' : issue ? displayIssues[issue]
      : preview && display?.rotation !== preview.rotation ? `Applying ${rotationNames[preview.rotation]}…`
      : display ? `${display.output} · ${rotationNames[display.rotation]}${currentLocked ? ' · Locked' : ''}`
        : 'Checking display…'}</p>
    {preview ? <>
      <p>Check the picture and tap all four corners. The previous orientation returns in {preview.seconds} seconds unless you keep this one.</p>
      <div>
        <Button disabled={disabled} onClick={() => admin.authorize(() => void change('cancel'))}>Revert</Button>
        <Button variant="primary" disabled={disabled || display?.rotation !== preview.rotation}
          onClick={() => admin.authorize(() => void change(preview.rotation))}>Keep orientation</Button>
      </div>
    </> : <>
      {lock && !currentLocked && <p>Locked to {rotationNames[lock.rotation]} on {lock.output}.</p>}
      {selected === 'auto' && <p>Automatic leaves rotation to Raspberry Pi OS.</p>}
      {choice && choice !== (lock?.rotation ?? 'auto') ?
        <Button variant="primary" disabled={disabled || (choice !== 'auto' && !display)}
          onClick={() => admin.authorize(() => void change(choice))}>
          {choice === 'auto' ? 'Remove lock' : choice === display?.rotation ? 'Lock orientation' : 'Preview rotation'}
        </Button> : display && !currentLocked &&
        <Button disabled={disabled} onClick={() => admin.authorize(() => void change(display.rotation))}>
          Lock current orientation
        </Button>}
    </>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
