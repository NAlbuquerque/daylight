import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { awards, photosEndpoint, type BallotEntry } from '../../domain/photos';
import { Button } from '../../ui/Controls';
import { AlbumPhoto } from './AlbumPhoto';

const pageSize = 9;

export function Ballot({ token }: { token: string }) {
  const panel = useRef<HTMLElement>(null);
  const [choices, setChoices] = useState<BallotEntry[]>();
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<number>();
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    panel.current?.scrollIntoView?.({ block: 'nearest' });
  }, [selected, page]);
  const current = choices?.find(photo => photo.number === selected);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    let revision: string | null = null;
    async function load() {
      try {
        const response = await fetch(photosEndpoint + '/ballot', {
          method: 'POST', headers: { 'X-Upload-Key': token, ...(revision && { 'X-Ballot-Revision': revision }) },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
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
      }
      timer = window.setTimeout(load, 5000);
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [token]);

  async function vote(award: string, number: number) {
    setBusy(true);
    try {
      const voter = localStorage.getItem('daylight.voter') ??
        Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('daylight.voter', voter);
      const response = await fetch(photosEndpoint + '/vote', {
        method: 'POST', signal: AbortSignal.timeout(5000),
        headers: { 'X-Upload-Key': token, 'X-Voter': voter, 'X-Award': award, 'X-Entry': String(number) },
      });
      if (!response.ok) {
        setStatus(response.status === 400 ? 'This photo is unavailable. Choose another.' : 'Scan the party code again.');
        return;
      }
      setPicks(previous => ({ ...previous, [award]: number }));
      setStatus('Vote saved for #' + number + ' · ' + award);
      setSelected(undefined);
    } catch {
      setStatus('Couldn’t vote. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const start = choices && page * pageSize < choices.length ? page * pageSize : 0;
  return <section ref={panel} className="party-ballot" aria-label="Photo awards">
    <p role="status">{error || status || (!choices ? 'Opening ballot…' : '')}</p>
    {choices && (current ? <>
      <Button disabled={busy} onClick={() => { setSelected(undefined); setStatus(''); }}><ChevronLeft /> Choose another photo</Button>
      {current.id && <AlbumPhoto key={current.id} token={token} photo={{ number: current.number, id: current.id }} />}
      <h2>Vote for #{current.number}</h2>
      <small>Tap an award to save your vote. Voting again replaces your pick for that award.</small>
      {awards.map(award => <Button key={award} disabled={busy} onClick={() => void vote(award, current.number)}>
        {award}{picks[award] && <span>#{picks[award]}</span>}
      </Button>)}
    </> : choices.length ? <>
      <h2>Pick a photo</h2>
      <small>{choices[0].id ? 'Tap a photo, then choose an award.' : 'Tap the number shown on the wall, then choose an award.'}</small>
      <div className="party-album-grid">
        {choices.slice(start, start + pageSize).map(photo =>
          <button type="button" key={photo.number} aria-label={'Vote for photo ' + photo.number}
            onClick={() => { setSelected(photo.number); setStatus(''); }}>
            {photo.id ? <><AlbumPhoto token={token} photo={{ id: photo.id, number: photo.number }} /><span>#{photo.number}</span></>
              : <b>#{photo.number}</b>}
          </button>)}
      </div>
      {choices.length > pageSize && <div className="album-actions">
        <Button shape="circle" aria-label="Previous photos" disabled={!start} onClick={() => setPage(start / pageSize - 1)}><ChevronLeft /></Button>
        <span>{start / pageSize + 1} / {Math.ceil(choices.length / pageSize)}</span>
        <Button shape="circle" aria-label="Next photos" disabled={start + pageSize >= choices.length} onClick={() => setPage(start / pageSize + 1)}><ChevronRight /></Button>
      </div>}
    </> : <p>Voting opens with the first photo.</p>)}
  </section>;
}
