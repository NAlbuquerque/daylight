import { useWallPageActive } from '../../lib/wallPageActivity';
import { Skeleton } from '../../ui/Skeleton';
import useEmblaCarousel from 'embla-carousel-react';
import { ListEnd, Play, ChevronLeft, ChevronRight, Music2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrangeFavorites } from './ArrangeFavorites';
import { orderedFavorites, type LibraryControls } from './library';
import { Button, Select } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import type { SonosFavorite, SonosFavorites } from './types';
import './favorites.css';

const itemsPerSlide = 2;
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
  const [selectedId, setSelectedId] = useState<string>();
  const selectedIndex = Math.max(0, items.findIndex(({ id }) => id === selectedId));
  const selected = items[selectedIndex];
  const selectedSlide = Math.floor(selectedIndex / itemsPerSlide);
  const slideCount = Math.ceil(items.length / itemsPerSlide);
  const [crateSnaps, setCrateSnaps] = useState<number>();
  const lastSlide = (crateSnaps ?? slideCount) - 1;
  const order = JSON.stringify(items.map(({ id }) => id));
  const previousOrder = useRef(order);
  const [galleryRef, gallery] = useEmblaCarousel({
    align: 'start', containScroll: 'keepSnaps', dragFree: true,
    breakpoints: { '(prefers-reduced-motion: reduce)': { duration: 0 } },
    watchDrag: (api, event) => {
      event.stopPropagation();
      return !api.rootNode().closest('[aria-busy="true"]');
    },
  });

  useLayoutEffect(() => {
    if (!gallery) return;
    if (order !== previousOrder.current) {
      previousOrder.current = order;
      gallery.reInit({ startIndex: selectedSlide });
    } else if (gallery.selectedScrollSnap() !== selectedSlide) {
      gallery.scrollTo(selectedSlide, true);
    }
    const select = () => setSelectedId(items[gallery.selectedScrollSnap() * itemsPerSlide]?.id);
    gallery.on('select', select);
    return () => { gallery.off('select', select); };
  }, [gallery, items, order, selectedSlide]);
  useLayoutEffect(() => {
    if (!gallery) return;
    const measure = () => setCrateSnaps(gallery.scrollSnapList().length);
    measure();
    gallery.on('reInit', measure);
    return () => { gallery.off('reInit', measure); };
  }, [gallery]);

  useEffect(() => {
    if (!choice) return;
    const dismiss = (event: Event) => {
      if (!openSleeve.current?.contains(event.target as Node)) setChoice(undefined);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      openSleeve.current?.querySelector('button')?.focus({ preventScroll: true });
      setChoice(undefined);
    };
    const close = () => setChoice(undefined);
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    gallery?.on('scroll', close);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
      gallery?.off('scroll', close);
    };
  }, [choice, gallery]);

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
    openSleeve.current?.querySelector('button')?.focus({ preventScroll: true });
    setChoice(undefined);
    if (action === 'play') onPlay(favorite);
    else void enqueue(favorite.id);
  }

  function browse(index: number) {
    if (pending || index < 0 || index > lastSlide) return;
    if (gallery) gallery.scrollTo(index);
    else setSelectedId(items[index * itemsPerSlide].id);
  }

  const empty = list?.status === 'unavailable'
    ? 'Favorites are unavailable.' : 'Save a playable favorite in the Sonos app to see it here.';

  const pagination = selected && (
    <div className="sonos-favorites-pagination">
      <Button variant="soft" shape="circle" aria-label="Previous favorite" aria-disabled={pending || selectedSlide === 0} onClick={() => browse(selectedSlide - 1)}>
        <ChevronLeft size={22} aria-hidden="true" />
      </Button>
      <Button variant="soft" shape="circle" aria-label="Next favorite"
        aria-disabled={pending || selectedSlide >= lastSlide}
        onClick={() => browse(selectedSlide + 1)}>
        <ChevronRight size={22} aria-hidden="true" />
      </Button>
    </div>
  );

  return (
    <Panel as="article" className="module sonos-favorites" aria-label="Sonos Favorites" aria-busy={!list} data-wall-swipe="local">
      <header>
        <div className="sonos-favorites-heading">
          <h2>Favorites</h2>
        </div>
        {!editing && canFilter && <div className="sonos-tools">
          <Select aria-label="Filter favorites" value={collection || kind ? filter : ''} onChange={e => {
            setSelectedId(undefined);
            setFilter(e.target.value);
          }}>
            <option value="">All favorites</option>
            {collections.map(({ name }) => <option key={name} value={'group:' + name}>{name}</option>)}
            {kinds.map(item => <option key={item} value={'kind:' + item}>{item}s</option>)}
          </Select>
        </div>}
        {library && !!all.length && !editing && <Button variant="soft" disabled={library.locked || pending}
          onClick={() => { setFilter(''); setSelectedId(undefined); setEditing([...all]); }}>Arrange</Button>}
        {!editing && pagination}
      </header>
      {error && <p role="alert">{error}</p>}
      {editing && library ? <ArrangeFavorites items={editing} controls={library} close={() => setEditing(undefined)} /> : <>
        {selected ? <>
          <div className="sonos-favorites-gallery" ref={galleryRef} role="group" aria-label="Favorite album covers" aria-busy={pending}>
            <div className="sonos-favorites-track">
              {Array.from({ length: slideCount }, (_, slide) => {
                const start = slide * itemsPerSlide;
                return (
                  <div className="sonos-favorites-slide" key={items[start].id}>
                    {items.slice(start, start + itemsPerSlide).map((favorite, offset) => {
                      const active = start + offset === selectedIndex;
                      const starting = startingId === favorite.id;
                      const open = choice === favorite.id;
                      return <div className="sonos-crate-item" key={favorite.id} ref={open ? openSleeve : undefined}>
                        <Button variant="quiet" className="sonos-favorite" aria-current={active ? 'true' : undefined}
                          aria-label={starting ? `Starting ${favorite.title}` : `Options for ${favorite.title}`}
                          aria-expanded={open} aria-disabled={pending} title={favorite.title} onClick={() => {
                            if (pending) return;
                            setAddedId(undefined);
                            setChoice(open ? undefined : favorite.id);
                          }}>
                          <span className="sonos-favorite-jacket" aria-hidden="true">
                            <span className="sonos-favorite-disc sonos-vinyl-record">
                              {favorite.artwork && <img key={favorite.artwork} className="sonos-favorite-label" src={favorite.artwork} alt="" loading="lazy"
                                referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}
                            </span>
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
                        {open && <div className="sonos-favorite-actions" role="group" aria-label={favorite.title}>
                          <Button variant="primary" shape="circle" aria-label={`Play ${favorite.title}`} title="Play"
                            disabled={pending} onClick={() => choose(favorite, 'play')}><Play aria-hidden="true" /></Button>
                          {favorite.queueable && <Button variant="soft" shape="circle" aria-label="Add to end of queue" title="Add to end of queue"
                            disabled={pending} onClick={() => choose(favorite, 'append')}><ListEnd aria-hidden="true" /></Button>}
                        </div>}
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
