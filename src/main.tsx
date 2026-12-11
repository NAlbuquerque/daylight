import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyAppearance, readAppearance } from './ui/appearance';
import { applyTextSize, readTextSize, textSizeKey } from './ui/textSize';
import { installDragScroll } from './ui/dragScroll';
import './ui/theme.css';
import './styles.css';

installDragScroll(document);
applyAppearance(readAppearance());
applyTextSize(readTextSize());
const root = createRoot(document.getElementById('root')!);
const view = new URLSearchParams(window.location.search).get('view');
if (import.meta.env.DEV && view === 'modules') {
  window.addEventListener('storage', ({ key }) => {
    if (key === textSizeKey || key === null) applyTextSize(readTextSize());
  });
  void import('./dev/ModuleLab').then(({ ModuleLab }) => {
    root.render(<StrictMode><ModuleLab /></StrictMode>);
  });
} else if (view === 'video') {
  void import('./components/VideoRemote').then(({ VideoRemote }) => {
    root.render(<StrictMode><VideoRemote /></StrictMode>);
  });
} else if (view === 'manage' || view === 'edit') {
  void import('./components/PhoneConsole').then(({ PhoneConsole }) => {
    root.render(<StrictMode><PhoneConsole /></StrictMode>);
  });
} else {
  void import('./App').then(({ App }) => {
    root.render(<StrictMode><App /></StrictMode>);
  });
}
