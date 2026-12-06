import { Laptop, Moon, Sun, SunMoon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SettingChoices } from './SettingChoices';
import { appearanceKey, applyAppearance, readAppearance, saveAppearance } from './appearance';
import type { Appearance } from '../domain/wallAppearance';

const themeOptions = [
  { value: 'system', label: 'System', icon: <SunMoon size={19} /> },
  { value: 'light', label: 'Light', icon: <Sun size={19} /> },
  { value: 'dark', label: 'Dark', icon: <Moon size={19} /> },
] as const;
const browserThemeOptions = [
  { value: undefined, label: 'Use browser theme', icon: <Laptop size={19} /> },
  ...themeOptions,
];

export function WallThemeChoices({ value, onChange }: {
  value?: Appearance;
  onChange: (value?: Appearance) => void;
}) {
  return <SettingChoices label="Wall theme" value={value} options={browserThemeOptions} onChange={onChange} />;
}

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

  return <SettingChoices label="Appearance" value={appearance} options={themeOptions} onChange={(mode) => {
    saveAppearance(mode);
    setAppearance(mode);
  }} />;
}
