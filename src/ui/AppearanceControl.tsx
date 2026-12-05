import { Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from './Controls';
import { appearanceKey, applyAppearance, readAppearance, saveAppearance } from './appearance';
import { appearances, type Appearance } from '../domain/wallAppearance';

const options = {
  system: { label: 'System', Icon: Monitor },
  light: { label: 'Light', Icon: Sun },
  dark: { label: 'Dark', Icon: Moon },
} satisfies Record<Appearance, { label: string; Icon: typeof Monitor }>;

export function AppearanceControl() {
  const [appearance, setAppearance] = useState(readAppearance);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== appearanceKey && event.key !== null) return;
      const saved = readAppearance();
      applyAppearance(saved);
      setAppearance(saved);
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  return (
    <div className="appearance-control">
      <span aria-hidden="true">Appearance</span>
      <div className="appearance-options" role="group" aria-label="Appearance">
        {appearances.map((mode) => {
          const { label, Icon } = options[mode];
          return (
            <Button key={mode} variant="quiet" shape="circle" aria-label={label} title={label}
              aria-pressed={appearance === mode} onClick={() => {
                saveAppearance(mode);
                setAppearance(mode);
              }}>
              <Icon size={19} aria-hidden="true" />
            </Button>
          );
        })}
      </div>
    </div>
  );
}
