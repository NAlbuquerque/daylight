import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Images, X } from 'lucide-react';
import type { PartyAlbumSummary, PartyPhoto } from '../../domain/photos';
import { Button, Input, Select } from '../../ui/Controls';
import { DialogPanel } from '../../ui/Panel';
import { renderSheet, sheetPages, type Sheet } from './contactSheet';
import { contactSheetZip } from './contactSheetZip';

type Props = { album: PartyAlbumSummary; photos: PartyPhoto[] };

function useFileUrl(file?: Blob) {
  const [source, setSource] = useState<{ file: Blob; url: string }>();
  useEffect(() => {
    if (!file) {
      setSource(undefined);
      return;
    }
    const url = URL.createObjectURL(file);
    setSource({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return source && source.file === file ? source.url : '';
}

function SheetDialog({ album, photos, close }: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const job = useRef<AbortController | null>(null);
  const [size, setSize] = useState(4);
  const pages = useMemo(() => sheetPages(photos, size), [photos, size]);
  const [index, setIndex] = useState(0);
  const [preview, setPreview] = useState<Sheet>();
  const [includePhotos, setIncludePhotos] = useState(true);
  const [archive, setArchive] = useState<Blob>();
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const imageUrl = useFileUrl(preview?.jpeg);
  const zipUrl = useFileUrl(archive);

  useEffect(() => {
    dialog.current!.showModal();
    return () => job.current?.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setPreview(undefined);
    setError('');
    void renderSheet(album.id, album.theme, pages, index, controller.signal).then(sheet => {
      if (!controller.signal.aborted) setPreview(sheet);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Couldn’t load a photo. Check your connection and reopen the album.');
    });
    return () => controller.abort();
  }, [album.id, album.theme, pages, index]);

  async function prepare() {
    if (!preview || progress) return;
    const controller = new AbortController();
    job.current = controller;
    setError('');
    setProgress(1);
    try {
      const zip = await contactSheetZip(pages, includePhotos, async i => {
        controller.signal.throwIfAborted();
        setProgress(i + 1);
        return i === index ? preview : renderSheet(album.id, album.theme, pages, i, controller.signal);
      });
      if (!controller.signal.aborted) setArchive(zip);
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof RangeError
        ? 'Album too large. Try just the sheets or save individual pages.'
        : 'Couldn’t prepare the ZIP. Check your connection and try again.');
    } finally {
      if (!controller.signal.aborted) setProgress(0);
    }
  }

  return <DialogPanel ref={dialog} className="contact-sheets" aria-label="Contact sheets" onClose={close}>
    <header>
      <h2>Contact sheets</h2>
      <Button shape="circle" aria-label="Close contact sheets" onClick={() => dialog.current?.close()}><X /></Button>
    </header>
    <label>Photos per page
      <Select disabled={!!progress} value={size} onChange={event => {
        setSize(Number(event.target.value));
        setIndex(0);
        setArchive(undefined);
      }}>
        {[1, 2, 3, 4].map(n => <option key={n}>{n}</option>)}
      </Select>
    </label>
    <div className="sheet-preview">
      {imageUrl ? <img src={imageUrl} alt={pages[index].map(p => ['Photo ' + p.number, p.message, ...p.awards].filter(Boolean).join(' · ')).join('. ')} />
        : !error && <span role="status">Preparing preview…</span>}
    </div>
    <div className="album-actions">
      <Button shape="circle" aria-label="Previous sheet" disabled={!index || !!progress} onClick={() => setIndex(index - 1)}><ChevronLeft /></Button>
      <span>Page {index + 1} of {pages.length}</span>
      <Button shape="circle" aria-label="Next sheet" disabled={index + 1 >= pages.length || !!progress} onClick={() => setIndex(index + 1)}><ChevronRight /></Button>
      {imageUrl && <a href={imageUrl} download={preview?.name}>Save JPEG</a>}
    </div>
    <label>
      <Input type="checkbox" checked={includePhotos} disabled={!!progress} onChange={event => {
        setIncludePhotos(event.target.checked);
        setArchive(undefined);
      }} />
      Include individual photos and guestbook in ZIP
    </label>
    <small>Each JPEG shows the guest messages and awards. Add the pages to a shared album in Photos.</small>
    {error && <p role="alert">{error}</p>}
    <div className="album-actions" aria-live="polite">
      {progress ? <>
        <span>Preparing page {progress} of {pages.length}…</span>
        <Button onClick={() => { job.current?.abort(); setProgress(0); }}>Cancel</Button>
      </> : zipUrl ? <a href={zipUrl} download={'Party-' + album.id + '.zip'}><Download size={18} /> Download ZIP</a>
        : <Button variant="primary" disabled={!imageUrl} onClick={() => void prepare()}>Prepare ZIP</Button>}
    </div>
  </DialogPanel>;
}

export function ContactSheets({ album, photos }: Props) {
  // Keep pagination stable if guests upload more photos while the dialog is open.
  const [snapshot, setSnapshot] = useState<PartyPhoto[]>();
  return <>
    <Button onClick={() => setSnapshot(photos)}><Images size={18} /> Contact sheets</Button>
    {snapshot && <SheetDialog album={album} photos={snapshot} close={() => setSnapshot(undefined)} />}
  </>;
}
