import { Skeleton } from '../../ui/Skeleton';
import useEmblaCarousel from 'embla-carousel-react';
import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, Music2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { ArrangeFavorites } from './ArrangeFavorites';
import { orderedFavorites, type LibraryControls } from './library';
import { Button, Select } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import type { SonosFavorite, SonosFavorites } from './types';
import './favorites.css';

const galleryOptions = {
  align: 'center',
  containScroll: false,
  watchFocus: false,
  watchSlides: false,
  breakpoints: { '(prefers-reduced-motion: reduce)': { duration: 0 } },
} as const;
const noFavorites: readonly SonosFavorite[] = [];

export function Favorites({ list, library, pending, startingId, error, showLogo, crate = false, onOpen, onBack, backLabel = 'Back to Sonos player', onPlay }: {
  list?: SonosFavorites;
  library?: LibraryControls;
  pending: boolean;
  startingId?: string;
  error?: string;
  showLogo?: boolean;
  crate?: boolean;
  onOpen?: () => void;
  onBack?: () => void;
  backLabel?: string;
  onPlay: (favorite: SonosFavorite, button: HTMLButtonElement) => void;
}) {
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
  const itemsPerSlide = crate ? 2 : 1;
  const selectedSlide = Math.floor(selectedIndex / itemsPerSlide);
  const slideCount = Math.ceil(items.length / itemsPerSlide);
  const [crateSnaps, setCrateSnaps] = useState<number>();
  const lastSlide = (crate ? crateSnaps ?? slideCount : slideCount) - 1;
  const order = JSON.stringify(items.map(({ id }) => id));
  const previousOrder = useRef(order);
  const [galleryRef, gallery] = useEmblaCarousel({
    ...galleryOptions,
    ...(crate ? { align: 'start' as const, containScroll: 'keepSnaps' as const, dragFree: true, watchFocus: true } : { skipSnaps: true }),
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
  }, [gallery, items, itemsPerSlide, order, selectedSlide]);
  useLayoutEffect(() => {
    if (!crate || !gallery) return;
    const measure = () => setCrateSnaps(gallery.scrollSnapList().length);
    measure();
    gallery.on('reInit', measure);
    return () => { gallery.off('reInit', measure); };
  }, [crate, gallery]);

  useLayoutEffect(() => {
    if (!gallery) return;
    if (crate) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const painted = new WeakMap<HTMLElement, number>();
    const positionCovers = () => {
      const slides = gallery.slideNodes();
      const last = Math.max(0, slides.length - 1);
      // The slides are equally wide, so progress maps directly to a fractional cover index.
      const center = reducedMotion.matches ? gallery.selectedScrollSnap()
        : Math.max(0, Math.min(last, gallery.scrollProgress() * last));
      slides.forEach((slide, index) => {
        const offset = Math.max(-4, Math.min(4, index - center));
        if (painted.get(slide) === offset) return;
        painted.set(slide, offset);
        const distance = Math.abs(offset);
        // The vinyl only emerges as its sleeve settles into the center.
        const focus = Math.max(0, 1 - distance);
        const tilt = Math.sign(offset) * Math.min(distance, 1);
        slide.style.setProperty('--cover-turn', `${-54 * tilt}deg`);
        slide.style.setProperty('--cover-scale', String(.84 + .16 * focus));
        slide.style.setProperty('--cover-opacity', String(.72 + .28 * focus));
        slide.style.setProperty('--cover-layer', String(Math.max(0, 20 - Math.round(distance * 5))));
        slide.style.setProperty('--record-peek', `${1 + 25 * focus ** 3}%`);
      });
    };
    positionCovers();
    gallery.on('scroll', positionCovers).on('select', positionCovers).on('reInit', positionCovers).on('settle', positionCovers);
    reducedMotion.addEventListener('change', positionCovers);
    return () => {
      gallery.off('scroll', positionCovers).off('select', positionCovers).off('reInit', positionCovers).off('settle', positionCovers);
      reducedMotion.removeEventListener('change', positionCovers);
    };
  }, [crate, gallery]);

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
      {!crate && <span className="sonos-favorite-title" role="status" aria-label={startingId === selected.id
        ? `Starting ${selected.title}` : `${selected.title}, ${selectedIndex + 1} of ${items.length}`}>
        {startingId === selected.id ? 'Starting…' : selected.title}
      </span>}
      <Button variant="soft" shape="circle" aria-label="Next favorite"
        aria-disabled={pending || selectedSlide >= lastSlide}
        onClick={() => browse(selectedSlide + 1)}>
        <ChevronRight size={22} aria-hidden="true" />
      </Button>
    </div>
  );

  return (
    <Panel as="article" className="module sonos-favorites" data-crate={crate || undefined} aria-label="Sonos Favorites" aria-busy={!list} data-wall-swipe="local">
      <header>
        <div className="sonos-favorites-heading">
          {showLogo && <span className="sonos-wordmark" role="img" aria-label="Sonos" />}
          <h2>Favorites</h2>
        </div>
        {crate && !editing && canFilter && <div className="sonos-tools">
          <Select aria-label="Filter favorites" value={collection || kind ? filter : ''} onChange={e => {
            setSelectedId(undefined);
            setFilter(e.target.value);
          }}>
            <option value="">All favorites</option>
            {collections.map(({ name }) => <option key={name} value={'group:' + name}>{name}</option>)}
            {kinds.map(item => <option key={item} value={'kind:' + item}>{item}s</option>)}
          </Select>
        </div>}
        {crate && library && !!all.length && !editing && <Button variant="soft" disabled={library.locked || pending}
          onClick={() => { setFilter(''); setSelectedId(undefined); setEditing([...all]); }}>Arrange</Button>}
        {crate && !editing && pagination}
        {onBack && (
          <Button className="sonos-favorites-return" variant="quiet" shape="circle" aria-label={backLabel}
            title={backLabel} onClick={onBack}><ArrowLeft aria-hidden="true" /></Button>
        )}
        {onOpen && <Button variant="quiet" shape="circle" aria-label="Open Sonos app" onClick={onOpen}><ArrowUpRight aria-hidden="true" /></Button>}
      </header>
      {error && <p role="alert">{error}</p>}
      {editing && library ? <ArrangeFavorites items={editing} controls={library} close={() => setEditing(undefined)} /> : <>
        {selected ? <>
          <div className="sonos-favorites-gallery" ref={galleryRef} role="group" aria-label="Favorite album covers" aria-busy={pending}>
            <div className="sonos-favorites-track">
              {Array.from({ length: slideCount }, (_, slide) => {
                const start = slide * itemsPerSlide;
                return (
                  <div className="sonos-favorites-slide" key={items[start].id} inert={!crate && Math.abs(slide - selectedSlide) > 1}
                    data-position={slide === selectedSlide ? 'center' : slide < selectedSlide ? 'before' : 'after'}>
                    {items.slice(start, start + itemsPerSlide).map((favorite, offset) => {
                      const active = start + offset === selectedIndex;
                      const starting = startingId === favorite.id;
                      const direct = crate || active;
                      return <Button key={favorite.id} variant="quiet" className="sonos-favorite" aria-current={active ? 'true' : undefined}
                        aria-label={starting ? `Starting ${favorite.title}` : direct ? `Play ${favorite.title}` : `Show ${favorite.title}`}
                        aria-disabled={pending} title={favorite.title} onClick={(event) => {
                          if (pending) return;
                          if (direct) onPlay(favorite, event.currentTarget);
                          else browse(slide);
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
                        {crate && <span className="sonos-crate-title">{starting ? 'Starting…' : favorite.title}</span>}
                      </Button>;
                    })}
                  </div>
                );
              })}
            </div>
          </div>
          {!crate && pagination}
        </> : !list ? <Skeleton label="Loading favorites" /> : <p role="status">{collection && all.length ? 'Use Arrange to add favorites to this collection.' : empty}</p>}
      </>}
    </Panel>
  );
}
