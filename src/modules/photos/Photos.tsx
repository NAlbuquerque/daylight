import { dismissDialog } from '../../ui/dismissDialog';
import { Skeleton } from '../../ui/Skeleton';
import { ArrowLeft, PartyPopper, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { PhoneConsoleAccess } from '../../components/PhoneConsoleAccess';
import { defaultPartyTheme, isPartyTheme, partyThemeIds, photosEndpoint, type PartyThemeId } from '../../domain/photos';
import { DialogPanel } from '../../ui/Panel';
import { partyThemes } from './party';
import { Button, Select } from '../../ui/Controls';
import { useWallPageActive } from '../../lib/wallPageActivity';
import type { usePhotos } from './usePhotos';
import { PartyAlbums } from './PartyAlbums';
import { PhotoUpload } from './PhotoUpload';
import './photos.css';

type Props = ReturnType<typeof usePhotos> & {
  addresses?: string[];
  onPreview: (theme: PartyThemeId) => void;
  partySetup: string;
  onParty?: (theme: PartyThemeId) => void;
  onResume: () => void;
  onEnd: () => void;
};

export function Photos(props: Props) {
  return useWallPageActive() ? <Gallery {...props} /> : null;
}

function Gallery({ addresses, onParty, onResume, onEnd, onPreview, partySetup, library, pending, error, setRemoved, deleteForever }: Props) {
  const [removed, showRemoved] = useState(false);
  const [selected, select] = useState<string>();
  const [failure, setFailure] = useState('');
  const [selection, setSelection] = useState<PartyThemeId>(defaultPartyTheme);
  const theme = library?.party?.theme ?? selection;
  const start = useRef<HTMLDialogElement>(null);
  const confirmation = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState<{ id: string } | { removedRevision: string; count: number }>();
  const viewer = useRef<HTMLDialogElement>(null);
  const ids = removed ? library?.removed : library?.photos;

  function confirmDeletion(selection: NonNullable<typeof target>) {
    setFailure('');
    setTarget(selection);
    confirmation.current?.showModal();
  }

  async function move(id: string) {
    setFailure('');
    if (!await setRemoved(id, !removed)) setFailure('Couldn’t move the photo. Try again.');
  }

  return <section className="photos-app">
    <header>
      <h1>{removed ? 'Removed photos' : 'Photos'}</h1>
      {!removed && library?.party && <Button variant="primary" disabled={pending} onClick={onResume}>
        <PartyPopper /> Resume party
      </Button>}
      {!removed && !library?.party && <Button variant="primary" onClick={() => start.current?.showModal()}>
        <PartyPopper /> Party Mode
      </Button>}
      {removed && library && library.removed.length > 0 &&
        <Button disabled={pending} onClick={() => confirmDeletion({
          removedRevision: library.removedRevision, count: library.removed.length,
        })}><Trash2 /> Delete all</Button>}
      {removed ? <Button onClick={() => showRemoved(false)}><ArrowLeft /> Photos</Button>
        : !!library?.removed.length && <Button variant="quiet" onClick={() => showRemoved(true)}>
          <Trash2 size={20} /> Removed
        </Button>}
    </header>
    {!removed && library?.party && <div className="background-party">
      <span>{partyThemes[library.party.theme].label} · Uploads and voting are open</span>
      <Button disabled={pending} onClick={onEnd}>End party</Button>
    </div>}
    {!removed && library?.albums && <PartyAlbums albums={library.albums} livePhotos={library.party?.photos} />}
    <DialogPanel ref={confirmation} className="photo-confirm" aria-labelledby="photo-confirm-title"
      onClose={() => setTarget(undefined)}>
      <h2 id="photo-confirm-title">{target && 'count' in target
        ? `Delete everything in Removed (${target.count})?` : 'Delete this photo?'}</h2>
      {target && 'id' in target && <img src={photosEndpoint + '/' + target.id} alt="Photo to delete" />}
      <p>This permanently deletes the selected photos and any attached party messages and votes from the Pi. You can’t undo this.</p>
      <Button onClick={() => confirmation.current?.close()}>Cancel</Button>
      <Button variant="primary" disabled={pending || !target} onClick={async () => {
        if (!target) return;
        confirmation.current?.close();
        setFailure(await deleteForever(target));
      }}>Delete forever</Button>
    </DialogPanel>
    <DialogPanel ref={start} className="party-start" aria-label="Party Mode">
      <h2>Party Mode</h2>
      <label className="party-theme">Theme
        <Select value={theme} disabled={!!library?.party} onChange={event => {
          if (isPartyTheme(event.target.value)) setSelection(event.target.value);
        }}>
          {partyThemeIds.map(id => <option key={id} value={id}>{partyThemes[id].label}</option>)}
        </Select>
      </label>
      <p>{partyThemes[theme].description}</p>
      <p>Only photos sent through the party code appear on the wall. Photos and messages go live immediately. Use your edit PIN to run the party in the background or end it.</p>
      {!onParty && <p>{partySetup}</p>}
      <Button onClick={() => start.current?.close()}>Cancel</Button>
      <Button variant={onParty ? 'secondary' : 'primary'} onClick={() => { start.current?.close(); onPreview(theme); }}>Preview party</Button>
      {onParty && <Button variant="primary" disabled={pending || !library} onClick={() => { start.current?.close(); onParty(theme); }}>
        Start party
      </Button>}
    </DialogPanel>
    {(failure || error) && <p role="alert">{failure || error}</p>}
    {!library && !error && <Skeleton label="Loading photos" />}
    {removed && !ids?.length && <p>No removed photos.</p>}
    <div className="photos-grid">
      {ids?.map((id, index) => <div key={id} className="photo-tile">
        <button className="photo-thumbnail" aria-label={`View photo ${index + 1}`} onClick={() => {
          select(id);
          viewer.current?.showModal();
        }}>
          <img src={photosEndpoint + '/' + id} alt="" loading="lazy" draggable={false} />
        </button>
        {removed && <Button className="photo-move photo-delete" shape="circle" disabled={pending}
          aria-label={`Permanently delete photo ${index + 1}`} onClick={() => confirmDeletion({ id })}>
          <Trash2 size={21} />
        </Button>}
        <Button className="photo-move" shape="circle" disabled={pending}
          aria-label={`${removed ? 'Restore' : 'Remove'} photo ${index + 1}`} onClick={() => void move(id)}>
          {removed ? <RotateCcw size={21} /> : <Trash2 size={21} />}
        </Button>
      </div>)}
      {!removed && library && <div className="photo-add">
        <h2><Plus aria-hidden="true" /> Add photos</h2>
        <PhoneConsoleAccess addresses={addresses ?? []} view="upload" uploadKey={library.uploadKey} />
        {!addresses?.length && <PhotoUpload compact />}
      </div>}
    </div>
    <dialog ref={viewer} className="photo-viewer" aria-label="Full-screen photo" onClose={() => select(undefined)}
      onCancel={event => {
        if (!event.cancelable) return;
        event.preventDefault();
        dismissDialog(event.currentTarget);
      }}>
      <button aria-label="Return to photo grid" onClick={() => dismissDialog(viewer.current)}>
        {selected && <img src={photosEndpoint + '/' + selected} alt="Selected photo" />}
      </button>
    </dialog>
  </section>;
}
