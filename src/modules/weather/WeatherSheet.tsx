import { dismissDialog } from '../../ui/dismissDialog';
import { useEffect, useRef, type ReactNode } from 'react';
import { DialogPanel } from '../../ui/Panel';
import { DialogCloseButton } from '../../ui/Controls';

export function WeatherSheet({ label, children, onClose, fullscreen = false }: {
  label: string; children: ReactNode; onClose: () => void; fullscreen?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const sheet = ref.current!;
    sheet.showModal();
    return () => sheet.close();
  }, []);
  return <DialogPanel data-maximized="true" ref={ref} aria-label={label} className="weather-sheet" data-fullscreen={fullscreen}
    onClose={event => { if (!event.currentTarget.open) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) dismissDialog(event.currentTarget); }}>
    <div>
      <header className="weather-station-heading"><h2>{label}</h2><form method="dialog"><DialogCloseButton /></form></header>
      {children}
    </div>
  </DialogPanel>;
}
