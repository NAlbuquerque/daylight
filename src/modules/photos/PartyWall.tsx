import { usePartyUpload } from './usePartyUpload';
import { PartyStandings } from './PartyStandings';
import { WifiCodeButton } from '../../components/GuestWifi';
import { PartyBackupCode } from './PartyBackupCode';
import { AlbumPhoto } from './AlbumPhoto';
import { Fireworks, Confetti } from './PartyDecor';
import coast from '../../assets/screen-saver/coast.jpg';
import mountains from '../../assets/screen-saver/mountains.jpg';
import flowers from '../../assets/screen-saver/wildflowers.jpg';
import { useEffect, useMemo, useState } from 'react';
import { LockKeyhole, Martini, Sparkles, Trophy, Images } from 'lucide-react';
import { PhoneConsoleAccess } from '../../components/PhoneConsoleAccess';
import { awards, defaultPartyTheme, photosEndpoint, type PartyThemeId, type PartyPhoto, type PhotoLibrary } from '../../domain/photos';
import { Button } from '../../ui/Controls';
import { partyClock, partyMidnight, partyThemes } from './party';
import './party.css';

const samples: PartyPhoto[] = [coast, mountains, flowers].map((id, index) => ({
  id, number: index + 1, message: '', awards: [],
  votes: Object.fromEntries(awards.map((name, i) => [name, [7, 4, 2][(index + i) % 3]])),
}));

type WallPhoto = Omit<PartyPhoto, 'message'> & { message?: string };

function Booth({ photos, elapsed, paused, preview, token, firstPhoto }: {
  firstPhoto?: string;
  preview: boolean; photos: WallPhoto[]; elapsed: number; paused: boolean; token?: string;
}) {
  const featured = usePartyUpload(photos, paused ? 'paused' : 'playing');
  const [offset] = useState(() => {
    if (!firstPhoto) return 0;
    // The last print in the stack is the one facing the viewer.
    const index = photos.findIndex(photo => photo.id === firstPhoto);
    return index < 0 ? 0 : index + photos.length - Math.min(2, photos.length - 1);
  });
  if (paused) return null;
  const current = photos.find(photo => photo.id === featured);
  if (current) return <div className="party-feature" key={featured}>
    {token ? <AlbumPhoto photo={current} token={token} /> :
      <img alt="New party photo" src={photosEndpoint + '/' + featured} />}
    <p>#{current.number} {current.message}</p>
    <Confetti />
  </div>;
  if (!photos.length) return <div className="party-empty">
    <div><Martini /><Martini /><Sparkles /></div>
    <strong>First shot of the night?</strong>
    <span>{token ? 'New photos will appear here.' : 'Scan below to start the photo wall.'}</span>
  </div>;
  const start = offset + Math.floor(elapsed / 9000);
  const front = photos[(start + Math.min(2, photos.length - 1)) % photos.length];
  const caption = front.awards.length ? '★ ' + front.awards.join(' · ') : front.message;
  return <div className="party-prints">
    {Array.from({ length: Math.min(3, photos.length) }, (_, i) => {
      const photo = photos[(start + i) % photos.length];
      const { id, number } = photo;
      return <figure key={id}>
        {token ? <AlbumPhoto photo={photo} token={token} /> :
          <img src={preview ? id : photosEndpoint + '/' + id} alt="Party snapshot" />}
        <figcaption>#{number}</figcaption>
      </figure>;
    })}
    {caption && <div className="party-caption">#{front.number} · {caption}</div>}
  </div>;
}

type Props = {
  previewTheme?: PartyThemeId;
  firstPhoto?: string;
  library?: PhotoLibrary;
  timeZone: string;
  addresses?: string[];
  guest?: { token: string; theme: PartyThemeId; started: number; photos: WallPhoto[] };
  error?: string;
  pending?: boolean;
  onBackground?: () => void;
  onEnd: () => void;
};

export function PartyWall({ guest, previewTheme, firstPhoto, library, timeZone, addresses, error, pending, onBackground, onEnd }: Props) {
  const [now, setNow] = useState(Date.now);
  const [showStandings, setShowStandings] = useState(false);
  const [opened] = useState(Date.now);
  const [rehearsal, setRehearsal] = useState<number>();
  const preview = !!previewTheme;
  const party = guest ?? (previewTheme ? { theme: previewTheme, started: opened, key: '', photos: samples } : library?.party);
  const theme = partyThemes[party?.theme ?? defaultPartyTheme];
  const { challenges } = theme;
  const midnight = useMemo(() => partyMidnight(theme, timeZone), [theme, timeZone]);
  useEffect(() => {
    let timer: number;
    function tick() {
      const time = Date.now();
      setNow(time);
      timer = window.setTimeout(tick, 1000 - time % 1000);
    }
    timer = window.setTimeout(tick, 1000 - Date.now() % 1000);
    return () => clearTimeout(timer);
  }, []);
  const clock = midnight !== undefined ? partyClock(rehearsal ?? midnight, now) : undefined;
  const elapsed = Math.max(0, now - (party?.started ?? now));
  const countdown = clock?.phase === 'countdown';
  const toast = clock?.phase === 'toast';
  const standings = showStandings && !guest && !countdown && !toast;
  return <main data-standings={standings} className="party-wall" data-theme={party?.theme} data-phase={clock?.phase}>
    {theme.fireworks && <Fireworks />}
    {party && <>
      <header>
        <span>{standings ? theme.label : clock && clock.seconds <= 0 ? theme.celebration : theme.heading}</span>
        <h1>{standings ? 'Live standings' : countdown ? clock.seconds : theme.title}</h1>
        {clock?.phase === 'party' && <div className="party-time">{clock.time}</div>}
      </header>
      <Booth token={guest?.token} preview={preview} photos={party.photos} firstPhoto={firstPhoto}
        elapsed={firstPhoto ? Math.max(0, now - opened) : elapsed} paused={countdown || toast || standings} />
      {toast && <Confetti />}
      {!countdown && !toast && <>
        {standings ? <PartyStandings photos={party.photos} preview={preview} /> : <section className="party-challenge">
          <span>✦ &nbsp; Photo challenge &nbsp; ✦</span>
          <p>{challenges[Math.floor(elapsed / 120000) % challenges.length]}</p>
        </section>}
        {!guest && <section className="party-scan">
          {preview ? clock && <Button onClick={() => setRehearsal(Date.now() + 10000)}>Preview final 10 seconds</Button> : addresses?.length ? <>
            <PhoneConsoleAccess addresses={addresses.slice(0, 1)} view="upload" uploadKey={'key' in party ? party.key : undefined} />
            <div><strong>Join the photo wall</strong>
              <p>Connect to the same Wi-Fi.<br />Scan to share and vote.</p>
              <div className="party-code-actions">
                {!!library?.party?.wifiRevision && <WifiCodeButton key={library.party.wifiRevision} wall />}
                {addresses[0].startsWith('http:') && library?.party?.key &&
                  <PartyBackupCode key={library.party.key} token={library.party.key} />}
              </div>
            </div>
          </> : <strong>Waiting for Wi-Fi…</strong>}
        </section>}
      </>}
    </>}
    {!party && <p>{library && !pending ? 'Waiting for the party session…' : 'Opening the photo wall…'}</p>}
    <footer>
      <span role="status">{preview ? 'Preview · Sample photos' : error || (party && `${party.photos.length} ${party.photos.length === 1 ? 'photo' : 'photos'}`)}</span>
      {party && !guest && !countdown && !toast && <Button className="party-results-toggle" onClick={() => setShowStandings(value => !value)}>
        {standings ? <><Images aria-hidden /> Back to photos</> : <><Trophy aria-hidden /> Live standings</>}
      </Button>}
      {onBackground && !preview && <Button variant="quiet" disabled={pending} onClick={onBackground}>
        <LockKeyhole size={18} /> Run in background
      </Button>}
      <Button variant="quiet" disabled={pending} onClick={onEnd}>{guest ? 'Close live view' : preview ? 'Close preview' : <><LockKeyhole size={18} /> End party</>}</Button>
    </footer>
  </main>;
}
