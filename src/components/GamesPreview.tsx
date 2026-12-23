import { Gamepad2, Joystick, Play, Star, Tv } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../ui/Controls';
import './GamesPreview.css';

type Tile = { id: string; name: string; image?: string };
type Favorite = Tile & { system: string };
type GameSystem = Tile & { games: number };
type Library = {
  systems: number; games: number; partial: boolean;
  favorites?: Favorite[]; favoriteCount?: number; systemList?: GameSystem[];
};
const tilePage = 6;

function TileArtwork({ tile, system = false }: { tile: Tile; system?: boolean }) {
  const [failed, setFailed] = useState(false);
  return <span className="games-crt">
    {tile.image && !failed
      ? <img src={tile.image} loading="lazy" alt="" onError={() => setFailed(true)} />
      : <span className="games-tile-fallback">{system ? <Tv size={44} /> : <Gamepad2 size={44} />}</span>}
  </span>;
}

function GameLibrary({ library }: { library: Library }) {
  const [system, setSystem] = useState<string>();
  const [favoriteLimit, setFavoriteLimit] = useState(tilePage);
  const [systemLimit, setSystemLimit] = useState(tilePage);
  const [selected, setSelected] = useState<Favorite>();
  const systems = library.systemList ?? [];
  const favorites = (library.favorites ?? []).filter(game => !system || game.system === system);
  const systemName = (id: string) => systems.find(item => item.id === id)?.name ?? id.toUpperCase();
  function selectSystem(id?: string) {
    setSystem(id);
    setFavoriteLimit(tilePage);
    setSelected(undefined);
  }
  return <>
    <div className="games-library-heading">
      <h3><Star size={19} aria-hidden="true" /> Favorites{system ? ' · ' + systemName(system) : ''}</h3>
      {system && <Button variant="quiet" onClick={() => selectSystem()}>All systems</Button>}
    </div>
    {favorites.length ? <div className="games-tile-grid">
      {favorites.slice(0, favoriteLimit).map(game => <article className="games-tile" key={game.id}>
        <Button variant="quiet" className="games-tile-image" aria-label={'Play ' + game.name}
          aria-pressed={selected?.id === game.id} onClick={() => setSelected(game)}>
          <TileArtwork tile={game} />
          <span className="games-tile-play"><Play size={25} fill="currentColor" aria-hidden="true" /></span>
        </Button>
        <strong className="games-tile-title">{game.name}</strong>
        <span className="games-tile-description">{systemName(game.system)}</span>
      </article>)}
    </div> : <p className="games-empty">{system ? 'No saved favorites for this system.' : 'No saved favorites found.'}</p>}
    {selected && <div className="games-selection" role="status">
      <strong>{selected.name}</strong>
      <p>Direct play requires the Batocera startup handoff. Use Launch Games to open Batocera normally.</p>
      <Button variant="quiet" onClick={() => setSelected(undefined)}>Dismiss</Button>
    </div>}
    {favorites.length > favoriteLimit && <Button className="games-more" variant="quiet" onClick={() => setFavoriteLimit(limit => limit + tilePage)}>Show more favorites</Button>}
    {(library.favoriteCount ?? 0) > (library.favorites?.length ?? 0) && <small className="games-empty">Showing up to 120 saved favorites.</small>}
    <div className="games-library-heading">
      <h3><Joystick size={20} aria-hidden="true" /> Systems</h3>
    </div>
    {systems.length ? <div className="games-tile-grid">
      {systems.slice(0, systemLimit).map(item => <article className="games-tile" key={item.id}>
        <Button variant="quiet" className="games-tile-image" aria-label={'Filter favorites by ' + item.name}
          aria-pressed={system === item.id} onClick={() => selectSystem(system === item.id ? undefined : item.id)}>
          <TileArtwork tile={item} system />
          <span className="games-system-count">{item.games.toLocaleString('en-US')}</span>
        </Button>
        <strong className="games-tile-title">{item.name}</strong>
        <span className="games-tile-description">{item.games.toLocaleString('en-US')} games</span>
      </article>)}
    </div> : <p className="games-empty">No indexed systems found.</p>}
    {systems.length > systemLimit && <Button className="games-more" variant="quiet" onClick={() => setSystemLimit(limit => limit + tilePage)}>Show more systems</Button>}
  </>;
}

export function GamesPreview() {
  const [library, setLibrary] = useState<Library | null>();
  const [logoSource, setLogoSource] = useState<string | undefined>('/assets/batocera-logo.png');
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const response = await fetch('/api/games-library', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!response.ok) throw new Error('Library unavailable');
        const result = await response.json() as { library?: Library | null };
        if (!controller.signal.aborted) setLibrary(result.library ?? null);
      } catch {
        if (!controller.signal.aborted) setLibrary(null);
      }
      if (!controller.signal.aborted) timer = setTimeout(check, 60_000);
    }
    void check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);
  return <section className="games-preview" aria-label="Batocera game library">
    <div className="games-art">
      <img src="/assets/arcade-launch.jpg" alt="" />
      <div className="games-brand">
        {logoSource ? <img src={logoSource} alt="" onError={() => setLogoSource(
          import.meta.env.DEV && logoSource === '/assets/batocera-logo.png'
            ? 'https://raw.githubusercontent.com/Hew-ux/batocera-assets/main/logos/joystick-triangle.png'
            : undefined,
        )} /> : <Gamepad2 aria-hidden="true" size={28} />}
        <strong>BATOCERA</strong>
      </div>
    </div>
    <div className="games-library">
      <div role="status">
        {library ? <>
          <dl>
            <div><dt>Systems</dt><dd>{library.systems.toLocaleString('en-US')}</dd></div>
            <div><dt>Indexed games</dt><dd>{library.games.toLocaleString('en-US')}</dd></div>
            <div><dt>Favorites</dt><dd>{(library.favoriteCount ?? library.favorites?.length ?? 0).toLocaleString('en-US')}</dd></div>
          </dl>
          <small>{library.partial ? 'Partial game list' : 'From saved game lists'} · excludes hidden games</small>
        </> : <p>{library === undefined ? 'Reading game library…' : 'Library counts unavailable'}</p>}
      </div>
      {library && <GameLibrary library={library} />}
    </div>
  </section>;
}
