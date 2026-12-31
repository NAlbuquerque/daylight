import { BookOpen, History } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { Button, DialogCloseButton, Select } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import './reader.css';

export function Reader({ history = false, navigation, onClose, children }: {
  history?: boolean;
  navigation?: ReactNode;
  onClose?: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const Icon = history ? History : BookOpen;
  return <>
    <Button className="reader-open" variant="secondary" aria-haspopup="dialog"
      onClick={() => { setOpen(true); dialog.current?.showModal(); }}>
      <Icon size={20} aria-hidden="true" />{history ? 'Release history' : 'Help'}
    </Button>
    <DialogPanel ref={dialog} className="daylight-reader" data-maximized="true" aria-labelledby={titleId}
      onClose={() => { setOpen(false); onClose?.(); }}>
      <header className="reader-header">
        {history ? <History aria-hidden="true" /> : <img src="/assets/horizon.svg" width="32" height="32" alt="" />}
        <h2 id={titleId}>{history ? 'Release history' : navigation ? 'Daylight' : 'Daylight manual'}</h2>
        {navigation}
        <form method="dialog"><DialogCloseButton /></form>
      </header>
      {open && children}
    </DialogPanel>
  </>;
}

export function ReaderPages({ label, pages, selected, onSelect, extra, children }: {
  label: string;
  pages: { id: string; title: string; detail?: string }[];
  selected: string;
  onSelect: (id: string) => void;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return <div className="reader-body">
    <nav aria-label={label}>
      <div className="reader-index">
        <strong>{label}</strong>
        {pages.map(({ id, title, detail }) => <Button key={id} variant="quiet"
          aria-current={id === selected ? 'page' : undefined} onClick={() => onSelect(id)}>
          {title}{detail && <small>{detail}</small>}
        </Button>)}
      </div>
      <Select aria-label={label} value={selected} onChange={(event) => onSelect(event.target.value)}>
        {pages.map(({ id, title, detail }) => <option key={id} value={id}>{title}{detail && ' · ' + detail}</option>)}
      </Select>
      {extra}
    </nav>
    <article key={selected} tabIndex={0} aria-label={pages.find(({ id }) => id === selected)?.title}>
      <div className="reader-page">{children}</div>
    </article>
  </div>;
}
