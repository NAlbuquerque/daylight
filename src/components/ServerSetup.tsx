import { Skeleton } from '../ui/Skeleton';
import { useEffect, useState } from 'react';
import type { ShutdownStatus } from './ShutdownControl';

const driveLabels = {
  ready: 'Drive connected',
  missing: 'No USB drive detected',
  multiple: 'Multiple USB drives',
  unsupported: 'Unsupported system',
  error: 'Drive check failed',
};

export function ServerSetup({ system, phone = false }: { system?: ShutdownStatus | null; phone?: boolean }) {
  const drive = system?.gamingDrive;
  const batocera = drive ? driveLabels[drive] : system === undefined ? 'Checking…' : system ? 'Not configured' : 'Unavailable';
  const [rows, setRows] = useState<{ label: string; value: string }[] | null>();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/ui-config', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw new Error('Server setup unavailable');
        const { setup } = await response.json();
        if (!Array.isArray(setup)) throw new Error('Server setup unavailable');
        if (!controller.signal.aborted) setRows(setup);
      } catch {
        if (!controller.signal.aborted) setRows(null);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  if (!rows) return rows === null ? <p role="status">Server setup is unavailable.</p> : <Skeleton label="Loading server setup" />;
  return (
    <div className="server-setup">
      <dl>
        {rows.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        <div><dt>Batocera</dt><dd>{batocera}</dd></div>
      </dl>
      <p>{!phone && 'Manage iCloud calendars in the phone console under Settings → Integrations. '}Change credentials in the server environment and restart Daylight.</p>
    </div>
  );
}
