import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyAppearance, readAppearance } from './ui/appearance';
import { applyTextSize, readTextSize, textSizeKey } from './ui/textSize';
import { installDragScroll } from './ui/dragScroll';
import './ui/theme.css';
import './styles.css';

installDragScroll(document);
applyAppearance(readAppearance());
applyTextSize(readTextSize());
window.addEventListener('storage', ({ key }) => {
  if (key === textSizeKey || key === null) applyTextSize(readTextSize());
});
const root = createRoot(document.getElementById('root')!);
if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('view') === 'modules') {
  void import('./dev/ModuleLab').then(({ ModuleLab }) => {
    root.render(<StrictMode><ModuleLab /></StrictMode>);
  });
} else {
  root.render(<StrictMode><App /></StrictMode>);
}
