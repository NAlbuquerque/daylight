import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, ImagePlus } from 'lucide-react';
import { awards, photosEndpoint, type BallotEntry } from '../../domain/photos';
import { Button } from '../../ui/Controls';
import { AlbumPhoto } from './AlbumPhoto';
import { photoRequest } from './photoRequest';

const pageSize = 9;

type Award = typeof awards[number];
export type Picks = Partial<Record<Award, number>>;

export function Ballot({ token, picks, onVote, onBack, onUpload }: {
  token: string; picks: Picks; onVote: (award: Award, number: number) => void; onBack: () => void; onUpload: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [visible, setVisible] = useState(!document.hidden);
  const [choices, setChoices] = useState<BallotEntry[]>();
  const [page, setPage] = useState<number>();
  const [award, setAward] = useState<Award>();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    heading.current?.focus();
  }, [award]);
  useEffect(() => {
    function sync() {
      setVisible(!document.hidden);
      if (document.hidden) setChoices(undefined);
    }
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    let timer: number;
    let revision: string | null = null;
    async function load() {
      const request = photoRequest(6000, controller.signal);
      try {
        const response = await fetch(photosEndpoint + '/ballot', {
          method: 'POST', headers: { 'X-Upload-Key': token, ...(revision && { 'X-Ballot-Revision': revision }) },
          signal: request.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          setChoices(undefined);
          setError('Voting is closed or this link has expired.');
          return;
        }
        if (!response.ok) throw new Error();
        if (response.status !== 204) {
          const entries: BallotEntry[] = await response.json();
          if (controller.signal.aborted) return;
          setChoices(entries);
          revision = response.headers.get('X-Ballot-Revision');
        }
        setError('');
      } catch {
        if (controller.signal.aborted) return;
        setChoices(undefined);
        revision = null;
        setError('Couldn’t load the ballot. Retrying…');
      } finally {
        request.dispose();
      }
      timer = window.setTimeout(load, 5000);
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [token, visible]);

  async function vote(award: Award, number: number) {
    setStatus('Saving vote…');
    setBusy(true);
    const request = photoRequest(5000);
    try {
      const voter = localStorage.getItem('daylight.voter') ??
        Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('daylight.voter', voter);
      const response = await fetch(photosEndpoint + '/vote', {
        method: 'POST', signal: request.signal,
        headers: { 'X-Upload-Key': token, 'X-Voter': voter, 'X-Award': award, 'X-Entry': String(number) },
      });
      if (!response.ok) {
        setStatus(response.status === 400 ? 'This photo is unavailable. Choose another.' : 'Scan the party code again.');
        return;
      }
      onVote(award, number);
      setStatus('Vote saved for #' + number + '.');
      setAward(undefined);
    } catch {
      setStatus('Couldn’t vote. Try again.');
    } finally {
      request.dispose();
      setBusy(false);
    }
  }

  const start = page && choices && page * pageSize < choices.length ? page * pageSize : 0;
  const entries = new Set(choices?.map(photo => photo.number));
  const pick = award && picks[award];
  const shared = !!choices?.[0]?.id;
  return <section className="party-ballot" aria-label="Photo awards">
    <Button variant="quiet" className="party-back" disabled={busy} onClick={() => {
      if (!award) return onBack();
      setStatus('');
      setAward(undefined);
    }}><ChevronLeft aria-hidden /> {award ? 'Awards' : 'Back'}</Button>
    <h2 ref={heading} tabIndex={-1}>{award ?? 'Photo awards'}</h2>
    <p role="status">{error || (!choices ? 'Opening ballot…' : status)}</p>
    {choices?.length === 0 && <>
      <p>Voting opens with the first photo.</p>
      <Button variant="primary" onClick={onUpload}><ImagePlus aria-hidden /> Upload photos</Button>
    </>}
    {!!choices?.length && !award && <>
      {!status && <p>Choose an award to vote or change your pick.</p>}
      <div className="party-awards">
        {awards.map(name => {
          const number = picks[name];
          return <Button key={name} onClick={() => {
            setStatus('');
            setAward(name);
            const index = choices.findIndex(entry => entry.number === number);
            setPage(index < 0 ? 0 : Math.floor(index / pageSize));
          }}>
            {name}
            {number && entries.has(number) && <span><Check size={17} aria-hidden /> #{number}</span>}
            <ChevronRight size={20} aria-hidden />
          </Button>;
        })}
      </div>
    </>}
    {/* Reuse the current page of photos between awards. */}
    {!!choices?.length && page !== undefined && <div className="party-entries" hidden={!award}>
      {!status && <p>{shared ? 'Tap a photo to vote.' : 'Tap the number that matches the photo on the wall.'}</p>}
      <div className="party-album-grid" data-numbers={!shared}>
        {choices.slice(start, start + pageSize).map(photo =>
          <button type="button" key={photo.number} aria-label={'Vote for photo ' + photo.number}
            aria-pressed={photo.number === pick} disabled={busy} onClick={() => award && void vote(award, photo.number)}>
            {photo.id ? <><AlbumPhoto token={token} photo={{ id: photo.id, number: photo.number }} /><span>#{photo.number}</span></>
              : <b>#{photo.number}</b>}
            {photo.number === pick && <Check size={20} aria-hidden />}
          </button>)}
      </div>
      {choices.length > pageSize && <div className="album-actions">
        <Button shape="circle" aria-label="Previous photos" disabled={!start || busy} onClick={() => setPage(start / pageSize - 1)}><ChevronLeft /></Button>
        <span>{start / pageSize + 1} / {Math.ceil(choices.length / pageSize)}</span>
        <Button shape="circle" aria-label="Next photos" disabled={busy || start + pageSize >= choices.length} onClick={() => setPage(start / pageSize + 1)}><ChevronRight /></Button>
      </div>}
    </div>}
  </section>;
}
