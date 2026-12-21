import { ChevronDown, ChevronUp } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { acceptedPhotos } from '../lib/preparePhoto';
import { ProfileCrop } from './ProfileCrop';
import { Skeleton } from '../ui/Skeleton';
import { FamilyFaces } from '../modules/today/FamilyFaces';
import { familyLimit, type FamilyProfile, type FamilySnapshot } from '../modules/today/settings';
import { Button, Input } from '../ui/Controls';

export function FamilyProfiles({ setUnlocked }: { setUnlocked: (value: boolean) => void }) {
  const [saved, setSaved] = useState<FamilySnapshot>();
  const [profiles, setProfiles] = useState<FamilyProfile[]>([]);
  const focusNewPerson = useRef(false);
  const [expanded, setExpanded] = useState<number>();
  const [crop, setCrop] = useState<{ index: number; file: File }>();
  const [busy, setBusy] = useState(true);
  const [status, setStatus] = useState('');
  const request = useRef<AbortController | null>(null);
  const dirty = saved && JSON.stringify(profiles) !== JSON.stringify(saved.profiles);

  const sync = useCallback(async (update?: FamilySnapshot) => {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setStatus('');
    try {
      const response = await fetch('/api/family', {
        method: update ? 'PUT' : 'GET',
        headers: update ? { 'Content-Type': 'application/json' } : undefined,
        body: JSON.stringify(update),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      });
      if (controller.signal.aborted) return;
      if (response.status === 401) return setUnlocked(false);
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok && !result.latest) {
        setStatus(result.error || 'Could not update family profiles.');
        return;
      }
      const next: FamilySnapshot = response.ok ? result : result.latest;
      setExpanded(undefined);
      setSaved(next);
      setProfiles(next.profiles);
      setStatus(!response.ok ? result.error : update ? 'Family profiles saved.' : '');
    } catch {
      if (!controller.signal.aborted) setStatus('Could not reach Daylight. Try again.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }, [setUnlocked]);

  useEffect(() => {
    void sync();
    return () => request.current?.abort();
  }, [sync]);

  function change(next: FamilyProfile[]) {
    setProfiles(next);
    setStatus('');
  }

  function edit(index: number, fields: Partial<FamilyProfile>) {
    change(profiles.map((person, i) => i === index ? { ...person, ...fields } : person));
  }

  if (!saved) return busy ? <Skeleton label="Loading family profiles" /> : <>
    <p role="status">{status}</p>
    <Button onClick={() => void sync()}>Retry</Button>
  </>;

  return <>
    <div className="family-editor">
      <p>Use the email on calendar invitations. The wall shows a photo or initials when that person is invited.</p>
      {profiles.map((person, index) =>
        <fieldset key={index} disabled={busy} aria-label={`Person ${index + 1}`}>
          <Button className="family-toggle" variant="quiet" aria-expanded={expanded === index}
            onClick={() => setExpanded(expanded === index ? undefined : index)}>
            <FamilyFaces people={[{ ...person, name: person.name.trim() || person.email || 'New person' }]} expanded />
            {expanded === index ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          </Button>
          {expanded === index && <>
            <label>Name<Input ref={input => {
              if (input && focusNewPerson.current) {
                focusNewPerson.current = false;
                input.focus();
              }
            }} value={person.name} maxLength={48} autoComplete="off"
              onChange={event => edit(index, { name: event.currentTarget.value })} /></label>
            <label>Email<Input type="email" value={person.email} maxLength={254} autoComplete="off"
              onChange={event => edit(index, { email: event.currentTarget.value })} /></label>
            <label>Photo<Input type="file" accept={acceptedPhotos} onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) setCrop({ index, file });
            }} /></label>
            {person.photo && <Button variant="quiet" onClick={() => edit(index, { photo: undefined })}>Use initials</Button>}
            <Button variant="quiet" onClick={() => {
              setExpanded(undefined);
              change(profiles.filter((_, i) => i !== index));
            }}>Remove person</Button>
          </>}
        </fieldset>)}
      <div className="phone-console-actions">
        <Button disabled={busy || profiles.length >= familyLimit}
          onClick={() => {
            focusNewPerson.current = true;
            setExpanded(profiles.length);
            change([...profiles, { name: '', email: '' }]);
          }}>Add person</Button>
        {dirty && <>
          <Button disabled={busy} onClick={() => { setExpanded(undefined); change(saved.profiles); }}>Discard</Button>
          <Button variant="primary" disabled={busy} onClick={() => void sync({ revision: saved.revision, profiles })}>Apply</Button>
        </>}
      </div>
      {status && <p role="status">{status}</p>}
    </div>
    {crop && <ProfileCrop file={crop.file} finish={photo => {
      if (photo) edit(crop.index, { photo });
      setCrop(undefined);
    }} />}
  </>;
}
