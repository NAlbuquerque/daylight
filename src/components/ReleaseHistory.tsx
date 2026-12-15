import { lazy, Suspense, useEffect, useState } from 'react';
import { Reader, ReaderPages } from '../help/Reader';
import { Button } from '../ui/Controls';
import { Skeleton } from '../ui/Skeleton';
import './release-notes.css';

const Markdown = lazy(() => import('react-markdown'));

export function ReleaseNotes({ notes }: { notes: string }) {
  return <div className="release-notes-content">
    <Suspense fallback={<Skeleton label="Loading release notes" />}>
      <Markdown skipHtml disallowedElements={['img']} urlTransform={(url) => url.startsWith('https://') ? url : undefined}
        components={{ a: ({ href, children }) => href ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <>{children}</> }}>
        {notes}
      </Markdown>
    </Suspense>
  </div>;
}

type Release = { tag: string; date?: string; notes: string };
type HistoryPage = { current?: string; releases: Release[]; more: boolean; stale?: boolean };

function Versions() {
  const [history, setHistory] = useState<HistoryPage>();
  const [selection, setSelection] = useState<string>();
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch('/api/releases?page=' + page, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!response.ok) throw new Error();
        const result = await response.json() as HistoryPage;
        if (controller.signal.aborted) return;
        setHistory((previous) => {
          if (!previous || page === 1) return result;
          const tags = new Set(previous.releases.map(({ tag }) => tag));
          return { ...result, stale: result.stale || previous.stale,
            releases: [...previous.releases, ...result.releases.filter(({ tag }) => !tags.has(tag))] };
        });
      } catch {
        if (!controller.signal.aborted) setError('Could not load release notes from GitHub.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void read();
    return () => controller.abort();
  }, [page, attempt]);

  const actions = loading ? <Skeleton label="Loading releases" /> : error ? <div role="alert">
    <p>{error}</p>
    <Button onClick={() => { setLoading(true); setError(''); setAttempt(attempt + 1); }}>Try again</Button>
  </div> : history?.more && <Button onClick={() => { setLoading(true); setPage(page + 1); }}>Load older releases</Button>;
  if (!history?.releases.length) return <div className="reader-message">{actions || 'No releases published yet.'}</div>;
  const { releases, current } = history;
  const selected = releases.find(({ tag }) => tag === (selection ?? current)) ?? releases[0];
  const date = (release: Release) => release.date ? new Date(release.date).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '';
  return <ReaderPages label="Releases" pages={releases.map((item) => ({
    id: item.tag, title: item.tag, detail: item.tag === current ? 'Installed' : date(item),
  }))} selected={selected.tag} onSelect={setSelection} extra={actions}>
    {history.stale && <p role="status">Showing cached release notes. GitHub is unavailable.</p>}
    <small>{[selected.tag === current && 'Installed', date(selected)].filter(Boolean).join(' · ')}</small>
    <h2>Daylight {selected.tag}</h2>
    {selected.notes ? <ReleaseNotes notes={selected.notes} /> : <p>No notes were published for this release.</p>}
  </ReaderPages>;
}

export function ReleaseHistory() {
  return <Reader history><Versions /></Reader>;
}
