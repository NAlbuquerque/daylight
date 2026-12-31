import coast from '../../assets/screen-saver/coast.jpg';
import mountains from '../../assets/screen-saver/mountains.jpg';
import flowers from '../../assets/screen-saver/wildflowers.jpg';
import { useEffect, useMemo, useState } from 'react';
import { LockKeyhole, Martini, Sparkles } from 'lucide-react';
import { PhoneConsoleAccess } from '../../components/PhoneConsoleAccess';
import { defaultPartyTheme, photosEndpoint, type PartyThemeId, type PartyPhoto, type PhotoLibrary } from '../../domain/photos';
import { Button } from '../../ui/Controls';
import { partyClock, partyMidnight, partyThemes } from './party';
import './party.css';

const samples: PartyPhoto[] = [coast, mountains, flowers].map((id, index) => ({
  id, number: index + 1, message: '', awards: [],
}));

function Fireworks() {
  return <svg className="party-sky" viewBox="0 0 600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <g id="party-burst">
        {Array.from({ length: 44 }, (_, i) => <path key={i} transform={`rotate(${i * 360 / 44})`}
          d={`M0 -28v-${35 + (i * 31 % 64)} m0 -8v-3`} stroke="currentColor" strokeWidth={i % 3 ? 1 : 2} />)}
      </g>
    </defs>
    <use href="#party-burst" x="40" y="114" />
    <use href="#party-burst" x="554" y="275" />
    <use href="#party-burst" x="78" y="684" />
    <use href="#party-burst" x="545" y="927" />
    {Array.from({ length: 112 }, (_, i) => <circle key={i} fill="currentColor"
      cx={i * 137 % 600} cy={i * i * 17 % 997} r={i % 5 ? 0.9 : 2} />)}
  </svg>;
}

function Confetti() {
  return <div className="party-confetti" aria-hidden="true">
    {Array.from({ length: 58 }, (_, i) => <i key={i} style={{
      left: (i * 47 % 100) + '%', animationDelay: (i * 17 % 31) / 10 + 's',
      animationDuration: (3 + i % 4) + 's',
    }} />)}
  </div>;
}

function Booth({ photos, elapsed, paused, preview }: { preview: boolean; photos: PartyPhoto[]; elapsed: number; paused: boolean }) {
  const [previous, setPrevious] = useState(photos);
  const [queue, setQueue] = useState<string[]>([]);
  if (previous !== photos) {
    setPrevious(photos);
    const known = new Set(previous.map(photo => photo.id));
    const active = new Set(photos.map(photo => photo.id));
    const added = photos.filter(photo => !known.has(photo.id)).map(photo => photo.id);
    setQueue([...queue.filter(id => active.has(id)), ...added]);
  }
  const featured = paused ? undefined : queue[0];
  useEffect(() => {
    if (!featured) return;
    const timer = setTimeout(() => setQueue(items => items.slice(1)), 6000);
    return () => clearTimeout(timer);
  }, [featured]);
  if (paused) return null;
  const current = photos.find(photo => photo.id === featured);
  if (current) return <div className="party-feature" key={featured}>
    <img alt="New party photo" src={photosEndpoint + '/' + featured} />
    <p>#{current.number} {current.message}</p>
    <Confetti />
  </div>;
  if (!photos.length) return <div className="party-empty">
    <div><Martini /><Martini /><Sparkles /></div>
    <strong>First shot of the night?</strong>
    <span>Scan below to start the photo wall.</span>
  </div>;
  const start = Math.floor(elapsed / 9000);
  const front = photos[(start + Math.min(2, photos.length - 1)) % photos.length];
  const caption = front.awards.length ? '★ ' + front.awards.join(' · ') : front.message;
  return <div className="party-prints">
    {Array.from({ length: Math.min(3, photos.length) }, (_, i) => {
      const { id, number } = photos[(start + i) % photos.length];
      return <figure key={id}><img src={preview ? id : photosEndpoint + '/' + id} alt="Party snapshot" />
        <figcaption>#{number}</figcaption>
      </figure>;
    })}
    {caption && <div className="party-caption">#{front.number} · {caption}</div>}
  </div>;
}

type Props = {
  previewTheme?: PartyThemeId;
  library?: PhotoLibrary;
  timeZone: string;
  addresses?: string[];
  error: string;
  pending: boolean;
  onEnd: () => void;
};

export function PartyWall({ previewTheme, library, timeZone, addresses, error, pending, onEnd }: Props) {
  const [now, setNow] = useState(Date.now);
  const [opened] = useState(Date.now);
  const [rehearsal, setRehearsal] = useState<number>();
  const preview = !!previewTheme;
  const party = previewTheme ? { theme: previewTheme, started: opened, key: '', photos: samples } : library?.party;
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
  return <main className="party-wall" data-theme={party?.theme} data-phase={clock?.phase}>
    {theme.fireworks && <Fireworks />}
    {party && <>
      <header>
        <span>{clock && clock.seconds <= 0 ? theme.celebration : theme.heading}</span>
        <h1>{countdown ? clock.seconds : theme.title}</h1>
        {clock?.phase === 'party' && <div className="party-time">{clock.time}</div>}
      </header>
      <Booth preview={preview} photos={party.photos} elapsed={elapsed} paused={countdown || toast} />
      {toast && <Confetti />}
      {!countdown && !toast && <>
        <section className="party-challenge">
          <span>✦ &nbsp; Photo challenge &nbsp; ✦</span>
          <p>{challenges[Math.floor(elapsed / 120000) % challenges.length]}</p>
        </section>
        <section className="party-scan">
          {preview ? clock && <Button onClick={() => setRehearsal(Date.now() + 10000)}>Preview final 10 seconds</Button> : addresses?.length ? <>
            <PhoneConsoleAccess addresses={addresses.slice(0, 1)} view="upload" uploadKey={party.key} />
            <div><strong>Join the photo wall</strong>
              <p>Connect to the same Wi-Fi.<br />Scan to share and vote.</p>
            </div>
          </> : <strong>Waiting for Wi-Fi…</strong>}
        </section>
      </>}
    </>}
    {!party && <p>{library && !pending ? 'Waiting for the party session…' : 'Opening the photo wall…'}</p>}
    <footer>
      <span role="status">{preview ? 'Preview · Sample photos' : error || (party && `${party.photos.length} ${party.photos.length === 1 ? 'photo' : 'photos'}`)}</span>
      <Button variant="quiet" disabled={pending} onClick={onEnd}>{preview ? 'Close preview' : <><LockKeyhole size={18} /> End party</>}</Button>
    </footer>
  </main>;
}
