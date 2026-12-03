import { useEffect, useState } from 'react';
import { Button } from './Controls';
import { readTextSize, saveTextSize, textSizeKey, textSizes, type TextSize } from './textSize';

const labels: Record<TextSize, string> = { standard: 'Standard', large: 'Large', 'extra-large': 'Extra large' };

export function TextSizeControl() {
  const [size, setSize] = useState(readTextSize);
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== textSizeKey && event.key !== null) return;
      setSize(readTextSize());
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  return (
    <div className="appearance-control">
      <span aria-hidden="true">Text size</span>
      <div className="appearance-options" role="group" aria-label="Text size">
        {textSizes.map((option, index) => (
          <Button key={option} variant="quiet" shape="circle" aria-label={labels[option]} title={labels[option]}
            aria-pressed={size === option} onClick={() => { saveTextSize(option); setSize(option); }}>
            <span aria-hidden="true" style={{ fontSize: 15 + index * 4, lineHeight: 1 }}>Aa</span>
          </Button>
        ))}
      </div>
    </div>
  );
}
