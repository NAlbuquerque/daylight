import { Download, Share, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../ui/Controls';
import { usePhoneInstall } from './usePhoneInstall';
import './home-screen-prompt.css';

type Scope = 'console' | 'party' | 'photos' | 'album' | 'video';

const hints: Record<Scope, string> = {
  console: 'Open the phone console from your Home Screen on this Wi-Fi.',
  party: 'Return to this party on the same Wi-Fi. After the party ends or Daylight restarts, the upload link expires.',
  photos: 'Return to Photos on the same Wi-Fi. Scan a new code after Daylight restarts.',
  album: 'Reopen the album on the same Wi-Fi while the host keeps sharing it.',
  video: 'Return to the video remote on the same Wi-Fi.',
};

export function ShortcutPrompt({ scope }: { scope: Exclude<Scope, 'console'> }) {
  const installation = usePhoneInstall();
  return <HomeScreenPrompt scope={scope} installation={installation} />;
}

export function HomeScreenPrompt({ scope, installation, permanent = false }: {
  scope: Scope;
  installation: ReturnType<typeof usePhoneInstall>;
  permanent?: boolean;
}) {
  const key = 'daylight.hideShortcut.' + scope;
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(key) === '1'; } catch { return false; }
  });
  if (installation.installed || (!permanent && dismissed)) return null;
  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(key, '1'); } catch { /* Dismiss for this visit. */ }
  };
  return <aside className="home-screen-prompt">
    {installation.install
      ? <Button variant="soft" onClick={installation.install}><Download size={18} aria-hidden="true" />Add to Home Screen</Button>
      : <details>
        <summary><Share size={18} aria-hidden="true" /> Add to Home Screen</summary>
        <p>{hints[scope]}</p>
        <p><strong>iPhone</strong> · In Safari, tap Share, then Add to Home Screen. Turn on Open as Web App if shown and tap Add. If Share is hidden, open the page menu first.</p>
        <p><strong>Android</strong> · In Chrome, open the menu and choose Add to Home screen.</p>
      </details>}
    {!permanent && <Button shape="circle" variant="quiet" aria-label="Dismiss Home Screen suggestion" onClick={dismiss}>
      <X size={18} aria-hidden="true" />
    </Button>}
  </aside>;
}
