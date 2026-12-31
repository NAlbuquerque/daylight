import { useEffect, useState } from 'react';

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
