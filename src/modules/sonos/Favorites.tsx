import { useWallPageActive } from '../../lib/wallPageActivity';
import { Skeleton } from '../../ui/Skeleton';
import { ChevronLeft, ChevronRight, Music2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FavoriteDetails } from './FavoriteDetails';
import { ArrangeFavorites } from './ArrangeFavorites';
import { orderedFavorites, type LibraryControls } from './library';
import { Button, Select } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import type { SonosFavorite, SonosFavorites } from './types';
import './favorites.css';

const itemsPerSlide = 3;
const noFavorites: readonly SonosFavorite[] = [];

export function Favorites({ list, library, pending, startingId, error, onEnqueue, onPlay }: {
  list?: SonosFavorites;
  library?: LibraryControls;
  pending: boolean;
  startingId?: string;
  error?: string;
  onEnqueue: (id: string) => Promise<boolean>;
  onPlay: (favorite: SonosFavorite) => void;
}) {
  const pageActive = useWallPageActive();
  const openSleeve = useRef<HTMLDivElement>(null);
  const [choice, setChoice] = useState<string>();
  const [addedId, setAddedId] = useState<string>();
  if (!pageActive && choice) setChoice(undefined);
  if (!pageActive && addedId) setAddedId(undefined);
  const [editing, setEditing] = useState<SonosFavorite[]>();
  const [filter, setFilter] = useState('');
  const all = list?.status === 'ready' ? orderedFavorites(list.items.filter(item => item.playable), library?.saved) : noFavorites;
  const collections = library?.saved?.collections ?? [];
  const kinds = [...new Set(all.flatMap(item => item.kind ? [item.kind] : []))];
  const canFilter = collections.length > 0 || kinds.length > 1 || (kinds.length > 0 && all.some(item => !item.kind));
  const collection = collections.find(item => filter === 'group:' + item.name);
  const kind = kinds.find(item => filter === 'kind:' + item);
  const items = collection ? all.filter(item => collection.ids.includes(item.id))
    : kind ? all.filter(item => item.kind === kind) : all;
  const galleryRef = useRef<HTMLDivElement>(null);
  const slideCount = Math.ceil(items.length / itemsPerSlide);
  const [position, setPosition] = useState({ first: true, last: true });
  const firstId = items[0]?.id;

  useLayoutEffect(() => {
    const gallery = galleryRef.current;
    if (!gallery) return;
    const measure = () => {
      const first = gallery.scrollLeft <= 1;
      const last = gallery.scrollLeft + gallery.clientWidth >= gallery.scrollWidth - 1;
      setPosition(previous => previous.first === first && previous.last === last ? previous : { first, last });
    };
    measure();
    gallery.addEventListener('scroll', measure);
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    observer?.observe(gallery);
    const slide = gallery.querySelector('.sonos-favorites-slide');
    if (slide) observer?.observe(slide);
    return () => {
      gallery.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, [editing, firstId, slideCount]);

  function closeDetails() {
    openSleeve.current?.querySelector('button')?.focus({ preventScroll: true });
    setChoice(undefined);
  }

  useEffect(() => {
    if (!choice) return;
    const dismiss = (event: Event) => {
      if (!openSleeve.current?.contains(event.target as Node)) setChoice(undefined);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      closeDetails();
    };
    const close = () => setChoice(undefined);
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    const gallery = galleryRef.current;
    const page = gallery?.closest('.wall-app-page');
    page?.addEventListener('scroll', close);
    gallery?.addEventListener('scroll', close);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
      page?.removeEventListener('scroll', close);
      gallery?.removeEventListener('scroll', close);
    };
  }, [choice]);

  useEffect(() => {
    if (!addedId) return;
    const timer = setTimeout(() => setAddedId(undefined), 3500);
    return () => clearTimeout(timer);
  }, [addedId]);

  async function enqueue(id: string) {
    const added = await onEnqueue(id);
    if (added) setAddedId(id);
  }

  function choose(favorite: SonosFavorite, action: 'play' | 'append') {
    if (pending) return;
    closeDetails();
    if (action === 'play') onPlay(favorite);
    else void enqueue(favorite.id);
  }

  function browse(direction: -1 | 1) {
    const gallery = galleryRef.current;
    const slide = gallery?.querySelector('.sonos-favorites-slide');
    if (pending || !gallery || !slide) return;
    gallery.scrollBy({
      left: direction * slide.getBoundingClientRect().width,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  const empty = list?.status === 'unavailable'
    ? 'Favorites are unavailable.' : 'Save a playable favorite in the Sonos app to see it here.';

  const pagination = !!items.length && (
    <div className="sonos-favorites-pagination">
      <Button variant="soft" shape="circle" aria-label="Previous favorite" aria-disabled={pending || position.first} onClick={() => browse(-1)}>
        <ChevronLeft size={22} aria-hidden="true" />
      </Button>
      <Button variant="soft" shape="circle" aria-label="Next favorite"
        aria-disabled={pending || position.last}
        onClick={() => browse(1)}>
        <ChevronRight size={22} aria-hidden="true" />
      </Button>
    </div>
  );

  return (
    <Panel as="article" className="module sonos-favorites" aria-label="Sonos Favorites" aria-busy={!list}>
      <header>
        <div className="sonos-favorites-heading">
          <h2>Favorites</h2>
        </div>
        {!editing && canFilter && <div className="sonos-tools">
          <Select aria-label="Filter favorites" value={collection || kind ? filter : ''} onChange={e => {
            if (galleryRef.current) galleryRef.current.scrollLeft = 0;
            setFilter(e.target.value);
          }}>
            <option value="">All favorites</option>
            {collections.map(({ name }) => <option key={name} value={'group:' + name}>{name}</option>)}
            {kinds.map(item => <option key={item} value={'kind:' + item}>{item}s</option>)}
          </Select>
        </div>}
        {library && !!all.length && !editing && <Button variant="soft" disabled={library.locked || pending}
          onClick={() => { setFilter(''); setEditing([...all]); }}>Arrange</Button>}
        {!editing && pagination}
      </header>
      {error && <p role="alert">{error}</p>}
      {editing && library ? <ArrangeFavorites items={editing} controls={library} close={() => setEditing(undefined)} /> : <>
        {items.length ? <>
          <div className="sonos-favorites-gallery" ref={galleryRef} role="group" aria-label="Favorite album covers" aria-busy={pending}>
            <div className="sonos-favorites-track">
              {Array.from({ length: slideCount }, (_, slide) => {
                const start = slide * itemsPerSlide;
                return (
                  <div className="sonos-favorites-slide" key={items[start].id}>
                    {items.slice(start, start + itemsPerSlide).map(favorite => {
                      const starting = startingId === favorite.id;
                      const open = choice === favorite.id;
                      return <div className="sonos-crate-item" key={favorite.id} ref={open ? openSleeve : undefined}>
                        <Button variant="quiet" className="sonos-favorite"
                          aria-label={starting ? `Starting ${favorite.title}` : `Options for ${favorite.title}`}
                          aria-haspopup="dialog" aria-expanded={open} aria-disabled={pending} title={favorite.title} onClick={() => {
                            if (pending) return;
                            setAddedId(undefined);
                            setChoice(open ? undefined : favorite.id);
                          }}>
                          <span className="sonos-favorite-jacket" aria-hidden="true">
                            <span className="sonos-favorite-sleeve">
                              <Music2 />
                              {favorite.artwork && <img key={favorite.artwork} src={favorite.artwork} alt="" loading="lazy" referrerPolicy="no-referrer"
                                onError={(event) => { event.currentTarget.hidden = true; }} />}
                            </span>
                            {starting && <span className="sonos-favorite-loading" />}
                          </span>
                          <span className="sonos-crate-title">{starting ? 'Starting…' : addedId === favorite.id
                            ? <span role="status">Added to queue</span> : favorite.title}</span>
                        </Button>
                        {open && <FavoriteDetails favorite={favorite} pending={pending}
                          close={closeDetails} choose={action => choose(favorite, action)} />}
                      </div>;
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </> : !list ? <Skeleton label="Loading favorites" /> : <p role="status">{collection && all.length ? 'Use Arrange to add favorites to this collection.' : empty}</p>}
      </>}
    </Panel>
  );
}
