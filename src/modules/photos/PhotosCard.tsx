import { Expand, Images, PartyPopper } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';
import { photosEndpoint, type PartyPhoto, type PhotoLibrary } from '../../domain/photos';
import { useWallPageActive } from '../../lib/wallPageActivity';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { Skeleton } from '../../ui/Skeleton';
import { Confetti } from './PartyDecor';
import { partyThemes } from './party';
import { usePartyUpload } from './usePartyUpload';
import './photos.css';
import './party.css';

export interface PhotosCardData {
  ids?: string[];
  party?: Pick<NonNullable<PhotoLibrary['party']>, 'theme' | 'started' | 'photos'>;
  failed?: boolean;
  imageUrl?: (id: string) => string;
}

type Props = { data: PhotosCardData; onOpen?: (photoId?: string) => void };
const empty: PartyPhoto[] = [];

function randomPhoto(ids: string[], current?: string): string | undefined {
  if (ids.length < 2) return ids[0];
  const index = current ? ids.indexOf(current) : -1;
  const next = Math.floor(Math.random() * (ids.length - Number(index >= 0)));
  return ids[index >= 0 && next >= index ? next + 1 : next];
}

function PhotoImage({ src }: { src: string }) {
  const active = useWallPageActive();
  const [previous, setPrevious] = useState<string>();
  const [loaded, setLoaded] = useState<string>();
  const [failed, setFailed] = useState<string>();
  // Preserve the loaded slide during a swipe, but don't request new images offscreen.
  if (!active && loaded !== src) return null;
  if (failed === src) return <span role="status">Photo unavailable</span>;
  return <>
    {previous && previous !== src && <img key={previous} src={previous} alt="" />}
    <img key={src} src={src} alt="" data-loaded={loaded === src}
      onLoad={() => { setLoaded(src); setFailed(undefined); }}
      onTransitionEnd={() => setPrevious(src)}
      onError={() => setFailed(src)} />
  </>;
}

function Rotation({ data: { ids = [], party, failed, imageUrl }, onOpen }: Props) {
  const active = useWallPageActive();
  const shots = party?.photos ?? empty;
  const featured = usePartyUpload(shots, active ? 'playing' : 'hidden');
  const [selected, select] = useState(() => party ? shots.at(-1)?.id : randomPhoto(ids));
  const current = party ? shots.find(photo => photo.id === (featured ?? selected)) ?? shots.at(-1) : undefined;
  const id = party ? current?.id : selected && ids.includes(selected) ? selected : ids[0];
  const multiple = (party ? shots : ids).length > 1;
  // Read the latest list without restarting the rotation on every vote or library refresh.
  const advance = useEffectEvent(() => {
    if (party) select(shots[(shots.findIndex(photo => photo.id === id) + 1) % shots.length].id);
    else select(randomPhoto(ids, id));
  });
  const delay = party ? 9000 : 120000;
  useEffect(() => {
    if (!active || featured || !multiple || failed) return;
    const timer = setInterval(() => advance(), delay);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- React Effect Events are non-reactive.
  }, [active, delay, failed, featured, multiple]);

  return <>
    {id ? <PhotoImage src={imageUrl ? imageUrl(id) : photosEndpoint + '/' + id} /> : <div className="photos-placeholder">
      {party ? <PartyPopper size={40} /> : <Images size={40} />}
      <h2>{party ? 'Waiting for the first photo' : failed ? 'Photos unavailable' : 'Photos'}</h2>
    </div>}
    {featured && <Confetti key={featured} />}
    {party && <span className="photos-party-badge">Party Mode</span>}
    {failed && <span className="photos-offline" role="status">Can’t refresh Photos</span>}
    {id && <div className="photos-caption">
      <div>
        {party && current && <span>{partyThemes[party.theme].label} · #{current.number}</span>}
        {(!party || current?.message) && <h2>{party ? current?.message : 'Photos'}</h2>}
      </div>
      {onOpen && <Expand aria-hidden size={26} />}
    </div>}
    {onOpen && <Button className="ui-module-trigger" variant="quiet"
      aria-label={party && !failed ? 'Open party wall' : 'Open Photos'} onClick={() => onOpen(current?.id)} />}
  </>;
}

export function PhotosCard({ data = { ids: [] }, onOpen }: Partial<Props>) {
  return <Panel as="article" className="module photos-card">
    {!data.ids && !data.failed && !data.party ? <>
      <Skeleton label="Loading photos" />
      {onOpen && <Button className="ui-module-trigger" variant="quiet" aria-label="Open Photos" onClick={() => onOpen()} />}
    </> : <Rotation key={data.party?.started ?? 'library'} data={data} onOpen={onOpen} />}
  </Panel>;
}
