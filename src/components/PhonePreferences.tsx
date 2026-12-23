import { Download, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { readAppearance, saveAppearance } from '../ui/appearance';
import { LocalAccentChoices } from '../ui/AccentChoices';
import { Button } from '../ui/Controls';
import { Panel } from '../ui/Panel';
import { SettingChoices } from '../ui/SettingChoices';

const themes = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

type InstallPrompt = Event & { prompt(): Promise<unknown> };

export function usePhoneInstall() {
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [installed, setInstalled] = useState(() =>
    window.matchMedia?.('(display-mode: standalone)').matches || Reflect.get(navigator, 'standalone') === true);

  useEffect(() => {
    function ready(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    }
    function installed() {
      setPrompt(undefined);
      setInstalled(true);
    }
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', ready);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  return { installed, install: prompt && (() => {
    setPrompt(undefined);
    void prompt.prompt().catch(() => { /* Keep manual instructions available. */ });
  }) };
}

export function PhonePreferences({ installed, install }: ReturnType<typeof usePhoneInstall>) {
  const [theme, setTheme] = useState(readAppearance);
  return <Panel as="section" className="phone-console-panel phone-preferences" aria-labelledby="phone-heading">
    <h2 id="phone-heading"><Smartphone aria-hidden="true" />This phone</h2>
    <SettingChoices label="Appearance" value={theme} options={themes}
      onChange={(value) => { saveAppearance(value); setTheme(value); }} />
    <LocalAccentChoices />
    {!installed && (install
      ? <Button variant="soft" onClick={install}><Download size={18} aria-hidden="true" />Add to Home Screen</Button>
      : <details>
        <summary>Add to Home Screen</summary>
        {!window.isSecureContext && <p>For full app installation, open the console over HTTPS. This address may only support a shortcut.</p>}
        <p><strong>iPhone</strong> · In Safari, tap Share, then Add to Home Screen. Turn on Open as Web App if shown.</p>
        <p><strong>Android</strong> · In Chrome, open the menu and choose Add to Home screen, then Install if available.</p>
      </details>)}
  </Panel>;
}
