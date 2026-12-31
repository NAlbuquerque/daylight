import type { usePhoneInstall } from './usePhoneInstall';
import { HomeScreenPrompt } from './HomeScreenPrompt';
import { Smartphone } from 'lucide-react';
import { useState } from 'react';
import { readAppearance, saveAppearance } from '../ui/appearance';
import { LocalAccentChoices } from '../ui/AccentChoices';
import { Panel } from '../ui/Panel';
import { SettingChoices } from '../ui/SettingChoices';

const themes = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

export function PhonePreferences({ installed, install }: ReturnType<typeof usePhoneInstall>) {
  const [theme, setTheme] = useState(readAppearance);
  return <Panel as="section" className="phone-console-panel phone-preferences" aria-labelledby="phone-heading">
    <h2 id="phone-heading"><Smartphone aria-hidden="true" />This phone</h2>
    <SettingChoices label="Appearance" value={theme} options={themes}
      onChange={(value) => { saveAppearance(value); setTheme(value); }} />
    <LocalAccentChoices />
    <HomeScreenPrompt scope="console" installation={{ installed, install }} permanent />
  </Panel>;
}
