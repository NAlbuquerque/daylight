import { AppearanceControl } from './ui/AppearanceControl';
import { Button, Input } from './ui/Controls';
import { useEffect, useRef, useState } from 'react';
import { Dashboard } from './components/Dashboard';
import { DashboardEditor } from './components/DashboardEditor';
import { defaultConfiguration, readLayoutSnapshot, type DashboardConfiguration, type LayoutSnapshot } from './domain/dashboard';
import { HelpGuide } from './help/HelpGuide';
import { visibleTodayEvents } from './modules/today/events';
import { nextTravelEvent } from './modules/today/travel';
import { useTravelEstimate } from './modules/today/useTravelEstimate';
import { useCalendar } from './modules/today/useCalendar';
import { TodaySettingsDialog } from './modules/today/TodaySettingsDialog';
import { LetterBoard } from './modules/letter-board/LetterBoard';
import { loadConfiguration, saveConfiguration } from './lib/storage';

const initialView = new URLSearchParams(window.location.search).get('view');
const wallView = initialView === 'wall' || initialView === 'board';

export function App() {
  const guideDialog = useRef<HTMLDialogElement>(null);
  const todayDialog = useRef<HTMLDialogElement>(null);
  const [cached] = useState(loadConfiguration);
  const [saved, setSaved] = useState<LayoutSnapshot | null>(null);
  const [draft, setDraft] = useState<{ configuration: DashboardConfiguration; revision: number } | null>(null);
  const [connected, setConnected] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [boardOpen, setBoardOpen] = useState(initialView === 'board');

  const configuration = draft?.configuration ?? saved?.configuration ?? cached;
  const calendarSnapshot = useCalendar(configuration.regionalPreferences.timeZone, !boardOpen);
  const calendar = calendarSnapshot?.data.status === 'demo' ? undefined
    : calendarSnapshot ?? { calendars: [], data: { status: 'loading' as const } };
  const travelEvent = wallView && !boardOpen && !draft && saved && calendar?.data.status === 'ready'
    && configuration.moduleSettings.agenda.showTravelEstimates !== false
    && calendar.travelCalendars && configuration.modules.some(({ id, enabled }) => id === 'agenda' && enabled)
    ? nextTravelEvent(visibleTodayEvents(calendar.data.events, configuration.moduleSettings.agenda, calendar.calendars),
      calendar.travelCalendars, Date.now())
    : undefined;
  const travel = useTravelEstimate(travelEvent?.id);
  const layoutLocked = saving || !saved;
  const conflict = draft !== null && saved !== null && draft.revision !== saved.revision;

  function openGuide() {
    guideDialog.current?.showModal();
  }

  function openTodaySettings() {
    todayDialog.current?.showModal();
  }

  useEffect(() => {
    if (saving) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch('/api/layout', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw new Error('Layout is unavailable.');
        const latest = readLayoutSnapshot(await response.json());
        if (!latest) throw new Error('Layout response is invalid.');
        if (controller.signal.aborted) return;
        setSaved((current) => current?.revision === latest.revision && current.requiresPin === latest.requiresPin ? current : latest);
        setConnected(true);
      } catch {
        if (!controller.signal.aborted) setConnected(false);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 1000);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [saving]);

  useEffect(() => {
    if (saved) saveConfiguration(saved.configuration);
  }, [saved]);

  function edit(next: DashboardConfiguration) {
    if (saving || !saved) return;
    setError('');
    setDraft((current) => ({ configuration: next, revision: current?.revision ?? saved.revision }));
  }

  function discard() {
    setDraft(null);
    setPin('');
    setError('');
  }

  async function apply() {
    if (!draft || !connected || saving || conflict) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/layout', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, pin }),
        signal: AbortSignal.timeout(5000),
      });
      const result = await response.json();
      if (response.ok) {
        const latest = readLayoutSnapshot(result);
        if (!latest) throw new Error('Layout response is invalid.');
        setSaved(latest);
        discard();
      } else {
        const latest = response.status === 409 ? readLayoutSnapshot(result.latest) : null;
        if (latest) setSaved(latest);
        setError(result.error || 'Could not apply the layout.');
      }
    } catch {
      setError('Could not confirm the save. Reconnecting to the dashboard.');
      setConnected(false);
    } finally {
      setPin('');
      setSaving(false);
    }
  }

  const layoutStatus = (
      <div className="layout-sync">
        <div role="status">
          {conflict ? 'Another screen saved a newer layout. Discard this draft to load it.'
            : error || (!connected ? 'Connecting to the shared layout…'
              : draft ? 'Previewing changes on this screen.' : 'Shared layout synced.')}
        </div>
        {wallView || boardOpen ? null : <div className="editor-utilities"><Button onClick={openGuide}>Help</Button><AppearanceControl /></div>}
        {draft ? (
          <form onSubmit={(event) => { event.preventDefault(); void apply(); }}>
            {saved?.requiresPin && !conflict ? (
              <label>Edit PIN <Input type="password" inputMode="numeric" autoComplete="off" required value={pin} onChange={(event) => setPin(event.target.value)} /></label>
            ) : null}
            <Button type="button" disabled={saving} onClick={discard}>Discard</Button>
            <Button variant="primary" type="submit" disabled={!connected || saving || conflict}>{saving ? 'Applying…' : 'Apply'}</Button>
          </form>
        ) : null}
      </div>
  );

  if (boardOpen) {
    return (
      <LetterBoard
        message={configuration.moduleSettings.letterBoard.message}
        canEdit={!layoutLocked}
        onChange={(message) => edit({
          ...configuration,
          moduleSettings: { ...configuration.moduleSettings, letterBoard: { message } },
        })}
        onClose={() => {
          if (initialView === 'board') window.history.replaceState(null, '', '?view=wall');
          setBoardOpen(false);
        }}
        status={!connected || draft || error ? layoutStatus : undefined}
      />
    );
  }

  return (
    <main className={wallView ? 'app wall-view' : 'app'}>
      {wallView ? null : (
        <>
          <header className="product">
            <i />Daylight <a href="?view=wall">Open wall view</a>
            <Button variant="quiet" onClick={() => setBoardOpen(true)}>Letter board</Button>
            {import.meta.env.DEV ? <a href="?view=modules">Module lab</a> : null}
          </header>
          {layoutStatus}
        </>
      )}
      <HelpGuide dialogRef={guideDialog} />
      <TodaySettingsDialog calendars={calendar?.calendars} dialogRef={todayDialog} value={configuration.moduleSettings.agenda}
        onChange={(agenda) => edit({ ...configuration, moduleSettings: { ...configuration.moduleSettings, agenda } })} />
      <div className="demo" inert={!wallView && layoutLocked}>
        <Dashboard
          configuration={configuration}
          calendar={calendar}
          travel={travel}
          onChange={edit}
          onHelp={wallView ? openGuide : undefined}
          onLetterBoard={wallView ? () => setBoardOpen(true) : undefined}
          onTodaySettings={wallView ? openTodaySettings : undefined}
          layoutStatus={wallView && (!connected || draft || error) ? layoutStatus : undefined}
          layoutLocked={layoutLocked}
        />
        {wallView ? null : (
          <DashboardEditor configuration={configuration} onChange={edit} onReset={() => edit(defaultConfiguration)}
            onTodaySettings={openTodaySettings} />
        )}
      </div>
    </main>
  );
}
