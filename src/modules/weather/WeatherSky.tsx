import type { CSSProperties } from 'react';
import type { MoonIllumination } from 'suncalc';
import type { DailyForecast } from './forecast';
import type { skyAt } from './sky';

function moonPath({ fraction, waxing }: MoonIllumination) {
  // An elliptical terminator sweeps from the lit edge to the opposite limb.
  const radius = Math.abs(1 - 2 * fraction) * 50;
  const outer = waxing ? 1 : 0;
  const inner = fraction > 0.5 ? outer : 1 - outer;
  return `M50 0 A50 50 0 0 ${outer} 50 100 A${radius} 50 0 0 ${inner} 50 0Z`;
}

export function WeatherSky({ progress, moon, condition }: ReturnType<typeof skyAt> & {
  condition?: DailyForecast['condition'];
}) {
  const altitude = Math.sin(Math.PI * progress);
  const position = {
    '--orb-x': `${moon ? 10 + 80 * progress : -4 + 108 * progress}%`,
    '--orb-y': `calc(var(--sky-height, 100%) * ${moon ? 0.72 - 0.5 * altitude : 0.95 - 0.73 * altitude})`,
    '--horizon': `${(1 - altitude) * 100}%`,
  } as CSSProperties;

  return (
    <div className="weather-sky" aria-hidden="true" data-sky={moon ? 'night' : condition ?? 'sunny'} style={position}>
      <div className="weather-orb">
        {moon && <svg viewBox="0 0 100 100">
          <path fill="currentColor" d={moonPath(moon)} />
        </svg>}
      </div>
    </div>
  );
}
