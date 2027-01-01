import { version } from '../package.json';
import { isPhoneLink } from './domain/phoneViews';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyAccent, applyAppearance, readAccent, readAppearance } from './ui/appearance';
import { applyTextSize, readTextSize, textSizeKey } from './ui/textSize';
import { installDragScroll } from './ui/dragScroll';
import { watchWall } from './lib/wallRecovery';
import './ui/theme.css';
import './styles.css';

installDragScroll(document);
applyAppearance(readAppearance());
applyAccent(readAccent());
applyTextSize(readTextSize());
const container = document.getElementById('root')!;
const query = new URLSearchParams(window.location.search);
const view = query.get('view');
const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const recovery = import.meta.env.PROD && window === window.top && local
  && !['touch', 'album', 'upload', 'video', 'manage', 'edit'].includes(view ?? '') ? watchWall(container) : undefined;
const root = createRoot(container, recovery ? {
  onUncaughtError(error) {
    console.error(error);
    recovery('render', error);
  },
} : undefined);
// Also fail closed when a static host or development SPA fallback serves the app shell.
if (!local && !isPhoneLink(query)) {
  root.render(<main className="daylight-start">Scan the QR code</main>);
} else if (import.meta.env.DEV && view === 'games-preview' && query.has('frame') && window.parent !== window) {
  void Promise.all([import('./dev/GamesLaunchPreview'), import('./dev/gamesLaunchFixture')]).then(
    ([{ GamesLaunchPreview }, { createGamesLaunchFetch }]) => {
      window.fetch = createGamesLaunchFetch(query.get('library'));
      root.render(<StrictMode><GamesLaunchPreview /></StrictMode>);
    },
  );
} else if (import.meta.env.DEV && (view === 'dev' || view === 'modules' || view === 'wall-preview' || view === 'games-preview')) {
  window.addEventListener('storage', ({ key }) => {
    if (key === textSizeKey || key === null) applyTextSize(readTextSize());
  });
  void import('./dev/DevTools').then(({ DevTools }) => {
    root.render(<StrictMode><DevTools view={view === 'dev' ? 'wall-preview' : view} /></StrictMode>);
  });
} else if (view === 'touch') {
  void import('./components/TouchTest').then(({ TouchTest }) => {
    root.render(<StrictMode><TouchTest /></StrictMode>);
  });
} else if (view === 'upload' || view === 'album') {
  void import('./modules/photos/PhotoUpload').then(({ UploadPage }) => {
    root.render(<StrictMode><UploadPage /></StrictMode>);
  });
} else if (view === 'video') {
  void import('./components/VideoRemote').then(({ VideoRemote }) => {
    root.render(<StrictMode><VideoRemote /></StrictMode>);
  });
} else if (view === 'manage' || view === 'edit') {
  document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover');
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    void navigator.serviceWorker.register('/console-worker.js').catch((error) => console.warn('Console offline page unavailable', error));
  }
  void import('./components/PhoneConsole').then(({ PhoneConsole }) => {
    root.render(<StrictMode><PhoneConsole /></StrictMode>);
  });
} else if (import.meta.env.DEV && query.get('mock-wall') === '1' && window.parent !== window) {
  void Promise.all([import('./App'), import('./dev/mockWallFetch'), import('./dev/wallScenarios')]).then(
    ([{ App }, { createMockWallFetch }, { readWallScenarios }]) => {
      const scenarios = readWallScenarios(query);
      window.fetch = createMockWallFetch(scenarios, window.location.origin, window.fetch.bind(window));
      root.render(<StrictMode><App mockWall mockDeliveryAt={scenarios.home === 'package' ? Date.now() : undefined} /></StrictMode>);
    },
  );
} else {
  // Keep the original logo mounted while React builds the wall underneath it.
  const startup = document.getElementById('startup')!;
  container.before(startup.parentElement!);
  container.inert = true;
  startup.textContent = 'Version ' + version + ' · Starting…';
  void import('./App').then(({ App }) => {
    startup.replaceChildren();
    root.render(<StrictMode><App startup={startup} /></StrictMode>);
  }).catch((error) => {
    if (!recovery) throw error;
    recovery('startup', error);
  });
}
