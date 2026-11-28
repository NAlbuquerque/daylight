import { useEffect, useState } from 'react';
import { Select } from './Controls';
import { appearanceKey, appearances, applyAppearance, readAppearance, saveAppearance, type Appearance } from './appearance';

const labels: Record<Appearance, string> = { system: 'System', light: 'Light', dark: 'Dark' };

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
    <label className="appearance-control">
      <span>Appearance</span>
      <Select value={appearance} onChange={(event) => {
        const next = event.target.value as Appearance;
        saveAppearance(next);
        setAppearance(next);
      }}>
        {appearances.map((mode) => <option value={mode} key={mode}>{labels[mode]}</option>)}
      </Select>
    </label>
  );
}
