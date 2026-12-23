import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { accents, type Accent } from '../domain/wallAppearance';
import { accentKey, applyAccent, readAccent, saveAccent } from './appearance';
import { Button } from './Controls';

const labels = {
  blue: 'Blue', sage: 'Sage', apricot: 'Apricot', lilac: 'Lilac', rose: 'Rose', aqua: 'Aqua',
  'warm-gray': 'Warm Gray', 'cool-gray': 'Cool Gray',
} as const;

export function AccentChoices({ value, onChange }: { value: Accent; onChange: (accent: Accent) => void }) {
  return <div className="ui-setting-choices">
    <span>Accent color · {labels[value]}</span>
    <div className="ui-accents" role="group" aria-label="Accent color">
      {accents.map((accent) => <Button key={accent} shape="circle" aria-label={labels[accent]}
        title={labels[accent]} aria-pressed={value === accent} onClick={() => onChange(accent)}>
        <span data-accent={accent}>{value === accent && <Check size={18} strokeWidth={3} aria-hidden="true" />}</span>
      </Button>)}
    </div>
  </div>;
}

export function LocalAccentChoices() {
  const [accent, setAccent] = useState(readAccent);
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== accentKey && event.key !== null) return;
      const saved = readAccent();
      applyAccent(saved);
      setAccent(saved);
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  return <AccentChoices value={accent} onChange={(next) => {
    saveAccent(next);
    setAccent(next);
  }} />;
}
