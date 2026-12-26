import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

export const BoardLights = memo(function BoardLights({ led, warm }: { led: boolean; warm: boolean }) {
  const wire = useRef<HTMLDivElement>(null);
  const [counts, setCounts] = useState({ across: 14, down: 22 });

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      const spacing = Math.max(20, Math.min(width, height) / (led ? 21 : 14));
      setCounts({ across: Math.floor(width / spacing), down: Math.floor(height / spacing) });
    });
    observer.observe(wire.current!);
    return () => observer.disconnect();
  }, [led]);

  const { across, down } = counts;
  let index = 0;
  return <div ref={wire} className="board-wire" data-led={led} data-warm={warm} aria-hidden="true">
    {['top', 'right', 'bottom', 'left'].map((side, i) =>
      <span key={side} className={'board-string string-' + side}>
        {Array.from({ length: (i % 2 ? down : across) + 1 }, (_, position) => {
          const bulb = index++;
          return <span key={position} className="board-socket" style={{
            '--bulb-color': 'var(--light-' + (bulb % 4) + ')',
            '--tilt': led ? '0deg' : (position === 0 ? -45 : bulb % 2 ? 12 : -12) + 'deg',
            '--phase': (bulb * 0.346) % 1,
          } as CSSProperties} />;
        })}
      </span>)}
  </div>;
});
