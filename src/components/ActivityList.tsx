import { Skeleton } from '../ui/Skeleton';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ActivitySnapshot, ActivitySource } from '../domain/activity';
import type { RegionalPreferences } from '../domain/dashboard';
import { moduleCatalog } from '../domain/moduleCatalog';
import { Button } from '../ui/Controls';

const sources: Record<ActivitySource, string> = {
  clock: moduleCatalog.clock.label,
  weather: moduleCatalog.weather.label,
  'time-weather': moduleCatalog['time-weather'].label,
  agenda: moduleCatalog.agenda.label,
  home: moduleCatalog.home.label,
  countdown: 'Next up',
  photos: moduleCatalog.photos.label,
  word: moduleCatalog.word.label,
  meals: moduleCatalog.meals.label,
  sonos: moduleCatalog.sonos.label,
  'letter-board': 'Letter Board',
  system: 'System',
};

export function ActivityList({ mode, preferences, authorize }: { mode: 'events' | 'log'; preferences?: RegionalPreferences; authorize: (action: () => void, force?: boolean) => void }) {
  const [snapshot, setSnapshot] = useState<ActivitySnapshot>();
  const [error, setError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const editing = useRef(false);
  const version = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function refresh() {
      if (!editing.current) {
        const requestVersion = version.current;
        try {
          const response = await fetch('/api/activity', {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
          });
          if (!response.ok) throw new Error();
          const next = await response.json() as ActivitySnapshot;
          if (!controller.signal.aborted && version.current === requestVersion) {
            setSnapshot(next);
            setError((current) => current === 'Activity is currently unavailable.' ? '' : current);
          }
        } catch {
          if (!controller.signal.aborted && version.current === requestVersion) {
            setError('Activity is currently unavailable.');
          }
        }
      }
      if (!controller.signal.aborted) timer = window.setTimeout(refresh, 5000);
    }

    void refresh();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, []);

  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editing.current) return;
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (!button) return;
    const value = button.value;
    authorize(() => void submit(value));
  }

  async function submit(value: string) {
    const action = value === 'clear' ? 'clear' : 'dismiss';
    editing.current = true;
    version.current++;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/activity', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, id: action === 'dismiss' ? Number(value) : undefined }),
        signal: AbortSignal.timeout(5000),
      });
      if (response.status === 401) { authorize(() => void submit(value), true); return; }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not update events.');
      setSnapshot(data as ActivitySnapshot);
      setConfirmClear(false);
    } catch (error) {
      setError(error instanceof Error && error.name === 'Error' ? error.message : 'Could not update events.');
    } finally {
      editing.current = false;
      setBusy(false);
    }
  }

  const formatter = new Intl.DateTimeFormat(preferences?.locale, {
    dateStyle: 'medium', timeStyle: 'short', timeZone: preferences?.timeZone, hour12: preferences && preferences.timeFormat === '12h',
  });
  const entries = mode === 'events' ? snapshot?.events : snapshot?.logs;
  return (
    <form className="activity-list" onSubmit={(event) => { void update(event); }}>
      {error ? <p role="status">{error}</p> : null}
      {!entries ? error ? <p>Try again in a moment.</p> : <Skeleton label="Loading activity" /> : null}
      {entries?.length === 0 ? <p>{mode === 'events' ? 'No events.' : 'No log entries.'}</p> : null}
      {mode === 'events' && !!snapshot?.events.length ? (
        <div className="activity-actions">
          {confirmClear ? (
            <>
              <span>Clear all events?</span>
              <Button onClick={() => setConfirmClear(false)}>Cancel</Button>
              <Button type="submit" value="clear" disabled={busy}>Clear all</Button>
            </>
          ) : <Button onClick={() => setConfirmClear(true)}>Clear events</Button>}
        </div>
      ) : null}
      {entries?.length ? (
        <ul role="list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <div>
                <strong>{sources[entry.source]}</strong>
                <p>{entry.message}</p>
                <small>{formatter.format(entry.createdAt)} · {'level' in entry ? entry.level
                  : entry.dismissedAt !== null ? 'Dismissed' : entry.lifetime === 'momentary' ? 'Momentary' : 'Permanent'}</small>
              </div>
              {'dismissedAt' in entry && entry.dismissedAt === null ? (
                <Button type="submit" value={entry.id} disabled={busy}>Dismiss</Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}
