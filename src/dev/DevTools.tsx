import { Fingerprint, Gamepad2, LayoutDashboard, PanelsTopLeft, Smartphone, Tablet } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Select } from '../ui/Controls';
import { Workspace } from './Workspace';
import './dev-tools.css';

const tools = {
  'wall-preview': { label: 'Wall preview', icon: Tablet, component: lazy(() => import('./WallPreview').then(m => ({ default: m.WallPreview }))) },
  modules: { label: 'Module lab', icon: PanelsTopLeft, component: lazy(() => import('./ModuleLab').then(m => ({ default: m.ModuleLab }))) },
  'games-preview': { label: 'Games', icon: Gamepad2, component: GamesPreview },
};

const shortcuts = [
  { href: '/?view=touch', label: 'Touch test', icon: Fingerprint },
  { href: '/?view=manage', label: 'Phone console', icon: Smartphone },
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
];

export function DevTools({ view }: { view: keyof typeof tools }) {
  const Tool = tools[view].component;
  return <div className="dev-shell">
    <header className="dev-bar">
      <h1><img src="/assets/horizon.svg" alt="" width="30" height="30" />Dev tools</h1>
      <nav aria-label="Development previews">
        {Object.entries(tools).map(([id, { label, icon: Icon }]) =>
          <a key={id} href={id === view ? location.search : `?view=${id}`} aria-current={view === id ? 'page' : undefined}>
            <Icon size={17} aria-hidden="true" />{label}
          </a>)}
      </nav>
      <nav aria-label="Daylight shortcuts">
        {shortcuts.map(({ href, label, icon: Icon }) =>
          <a key={href} href={href} title={label} aria-label={label}><Icon size={18} aria-hidden="true" /><span>{label}</span></a>)}
      </nav>
    </header>
    <Suspense fallback={<p role="status">Loading preview…</p>}><Tool /></Suspense>
  </div>;
}

function GamesPreview() {
  const [library, setLibrary] = useState(() => {
    const value = new URLSearchParams(location.search).get('library');
    return value === 'partial' || value === 'unavailable' ? value : 'complete';
  });
  return <Workspace controls={
    <section className="dev-section dev-fields">
      <label>Game library
        <Select value={library} onChange={event => {
          const value = event.currentTarget.value;
          history.replaceState(null, '', `?view=games-preview&library=${value}`);
          setLibrary(value);
        }}>
          <option value="complete">Complete</option>
          <option value="partial">Partial</option>
          <option value="unavailable">Unavailable</option>
        </Select>
      </label>
      <p>Uses sample games. Power requests are blocked.</p>
    </section>
  }>
    <iframe key={library} className="dev-games" title="Games launch preview" src={`/?view=games-preview&frame&library=${library}`} />
  </Workspace>;
}
