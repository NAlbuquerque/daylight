import { useEffect, useRef, useState } from 'react';

export function VideoVolume({ volume, onSetVolume }: {
  volume?: number;
  onSetVolume: (level: number) => void;
}) {
  const slider = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<number>();
  const reset = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const input = slider.current;
    if (!input) return;
    // A native change event fires when the user commits a drag or uses the keyboard.
    function commit(event: Event) {
      const level = (event.currentTarget as HTMLInputElement).valueAsNumber;
      onSetVolume(level);
      clearTimeout(reset.current);
      reset.current = setTimeout(() => setDraft(undefined), 2000);
    }
    input.addEventListener('change', commit);
    return () => input.removeEventListener('change', commit);
  }, [onSetVolume]);

  useEffect(() => () => clearTimeout(reset.current), []);

  const level = volume === undefined ? undefined : draft ?? volume;
  return <label className="video-remote-slider">
    <span>Volume <span>{level === undefined ? '' : `${level}%`}</span></span>
    <input ref={slider} type="range" min={0} max={100} value={level ?? 0}
      disabled={volume === undefined} aria-label="Volume" onChange={(event) => {
        clearTimeout(reset.current);
        setDraft(event.currentTarget.valueAsNumber);
      }} />
  </label>;
}
