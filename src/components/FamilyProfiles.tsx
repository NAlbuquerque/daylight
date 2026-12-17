import { FamilyFaces } from '../modules/today/FamilyFaces';
import { familyLimit, type FamilyProfile } from '../modules/today/settings';
import { Button, Input } from '../ui/Controls';

async function thumbnail(file: File) {
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    const context = canvas.getContext('2d');
    if (!context) throw new Error();
    const size = Math.min(image.width, image.height);
    context.drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 96, 96);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    image.close();
  }
}

export function FamilyProfiles({ profiles, change, busy, setBusy, setStatus }: {
  profiles: FamilyProfile[];
  change: (next: FamilyProfile[]) => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  setStatus: (message: string) => void;
}) {
  function edit(index: number, fields: Partial<FamilyProfile>) {
    change(profiles.map((person, i) => i === index ? { ...person, ...fields } : person));
  }

  async function choose(index: number, file: File) {
    setBusy(true);
    try {
      edit(index, { photo: await thumbnail(file) });
    } catch {
      setStatus('Could not read this photo. Try a JPEG or PNG.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="family-editor">
    <header><strong>Family profiles</strong>
      <Button disabled={busy || profiles.length >= familyLimit}
        onClick={() => change([...profiles, { name: '', email: '' }])}>Add person</Button>
    </header>
    <p>Use the email on calendar invitations. The wall shows a photo or initials when that person is invited.</p>
    {profiles.map((person, index) =>
      <fieldset key={index} disabled={busy} aria-label={`Person ${index + 1}`}>
        <header>
          <FamilyFaces people={[person]} expanded />
          <Button variant="quiet" onClick={() => change(profiles.filter((_, i) => i !== index))}>Remove person</Button>
        </header>
        <label>Name<Input value={person.name} maxLength={48} autoComplete="off"
          onChange={event => edit(index, { name: event.currentTarget.value })} /></label>
        <label>Email<Input type="email" value={person.email} maxLength={254} autoComplete="off"
          onChange={event => edit(index, { email: event.currentTarget.value })} /></label>
        <label>Photo<Input type="file" accept="image/*" onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void choose(index, file);
        }} /></label>
        {person.photo && <Button variant="quiet" onClick={() => edit(index, { photo: undefined })}>Use initials</Button>}
      </fieldset>)}
  </section>;
}
