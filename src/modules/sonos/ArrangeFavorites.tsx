import { ArrowDown, ArrowUp, GripVertical, Pin, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, Input, Select } from '../../ui/Controls';
import { orderedFavorites, type Library, type LibraryControls } from './library';
import type { SonosFavorite } from './types';

function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id];
}

export function ArrangeFavorites({ items, controls, close }: {
  items: SonosFavorite[]; controls: LibraryControls; close: () => void;
}) {
  const [revision] = useState(controls.revision);
  const [draft, setDraft] = useState<Library>(() => ({
    order: items.map(item => item.id), pinned: controls.saved?.pinned ?? [], collections: controls.saved?.collections ?? [],
  }));
  const [name, setName] = useState('');
  const [selected, select] = useState('');
  const [over, setOver] = useState<string>();
  const sorted = orderedFavorites(items, draft);
  const group = draft.collections.find(item => item.name === selected);
  const conflict = revision !== controls.revision;
  const valid = name.trim() && !draft.collections.some(item => item.name.toLowerCase() === name.trim().toLowerCase());
  const pinned = (id: string) => draft.pinned.includes(id);

  function move(from: number, to: number) {
    if (!sorted[to] || to === from || pinned(sorted[from].id) !== pinned(sorted[to].id)) return;
    const order = sorted.map(item => item.id);
    order.splice(to, 0, ...order.splice(from, 1));
    setDraft({ ...draft, order });
  }

  return <div className="sonos-arrange">
    <div className="sonos-tools">
      <Button onClick={close}>Cancel</Button>
      <Button variant="primary" disabled={controls.locked || conflict} onClick={() => controls.apply({
        ...draft, order: sorted.map(item => item.id),
      }, close)}>Apply</Button>
    </div>
    {conflict ? <p role="alert">The layout changed. Cancel and reopen Arrange to load the latest favorites.</p>
      : controls.error && <p role="alert">{controls.error}</p>}
    <form className="sonos-tools" onSubmit={event => {
      event.preventDefault();
      if (!valid) return;
      setDraft({ ...draft, collections: [...draft.collections, { name: name.trim(), ids: [] }] });
      select(name.trim());
      setName('');
    }}>
      <Input aria-label="New collection" placeholder="New collection" maxLength={40} value={name} onChange={e => setName(e.target.value)} />
      <Button type="submit" disabled={!valid}><Plus size={18} /> Create</Button>
    </form>
    {draft.collections.length > 0 && <div className="sonos-tools">
      <Select aria-label="Edit collection" value={selected} onChange={e => select(e.target.value)}>
        <option value="">Arrange all favorites</option>
        {draft.collections.map(({ name }) => <option key={name}>{name}</option>)}
      </Select>
      {group && <Button aria-label={`Delete collection ${group.name}`} onClick={() => {
        setDraft({ ...draft, collections: draft.collections.filter(item => item !== group) });
        select('');
      }}><Trash2 size={18} /> Delete collection</Button>}
    </div>}
    <p>{group ? 'Choose favorites to include in this collection.' : 'Drag the handles or use the arrows. Pinned favorites stay first.'}</p>
    {sorted.map(({ id, title, artwork }, index) => <div key={id} className="sonos-sort-row" data-sort-id={id} data-over={over === id}>
      {!group && <span className="sonos-grip" data-wall-swipe="local" aria-hidden="true"
        onPointerDown={e => { if (e.isPrimary) e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={e => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-sort-id]');
          const next = row?.dataset.sortId;
          setOver(next && pinned(next) === pinned(id) ? next : undefined);
        }}
        onPointerUp={e => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) move(index, sorted.findIndex(item => item.id === over));
          setOver(undefined);
        }} onLostPointerCapture={() => setOver(undefined)}><GripVertical /></span>}
      {artwork && <img src={artwork} loading="lazy" alt="" referrerPolicy="no-referrer" />}
      {group ? <label><input type="checkbox" checked={group.ids.includes(id)} onChange={() => setDraft({
        ...draft, collections: draft.collections.map(item => item === group ? { ...item, ids: toggle(item.ids, id) } : item),
      })} /> {title}</label> : <>
        <span className="sonos-sort-title">{title}</span>
        <Button shape="circle" variant={pinned(id) ? 'primary' : 'quiet'} aria-pressed={pinned(id)} aria-label={`Pin ${title}`}
          onClick={() => setDraft({ ...draft, pinned: toggle(draft.pinned, id) })}><Pin size={19} /></Button>
        {[-1, 1].map(step => <Button key={step} shape="circle" variant="quiet"
          disabled={!sorted[index + step] || pinned(sorted[index + step].id) !== pinned(id)}
          aria-label={`Move ${title} ${step < 0 ? 'up' : 'down'}`} onClick={() => move(index, index + step)}>
          {step < 0 ? <ArrowUp /> : <ArrowDown />}
        </Button>)}
      </>}
    </div>)}
  </div>;
}
