import { memo, useEffect, useRef, type CSSProperties } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import './board-garland.css';

// Scatter the Valentine hearts and lights once so editing or reloading a board never reshuffles it.
const flecks = Array.from({ length: 19 }, (_, i) => ({
  '--along': ((i * 37.7 + 2) % 100) + '%',
  '--across': ((i * 61.8 + 18) % 80 + 10) + '%',
  '--angle': i * 53 + 'deg',
  '--delay': -(i * 1.37) + 's',
} as CSSProperties));

// The thread is a quadratic Bézier with evenly spaced x coordinates.
function GarlandString({ count }: { count: number }) {
  return <div className="garland-string">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none">
      <path d="M0 0 Q50 200 100 0" fill="none" stroke="#ab6335" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      <path d="M0 0 Q50 200 100 0" fill="none" stroke="#ffdf9b" strokeWidth=".8" vectorEffect="non-scaling-stroke" />
    </svg>
    {Array.from({ length: count }, (_, i) => {
      const x = (i + .5) / count;
      return <span className="garland-charm" key={i} style={{
        left: x * 100 + '%', top: 400 * x * (1 - x) + '%',
        '--angle': (i * 13 % 21 - 10) + 'deg',
        '--delay': -i * 1.7 + 's',
      } as CSSProperties} />;
    })}
  </div>;
}

// Add a short, damped impulse to the ongoing sway without restarting its phase.
function gust(board: HTMLElement) {
  const direction = Math.random() < .5 ? -1 : 1;
  const strength = .65 + Math.random() * .35;
  const animations: Animation[] = [];
  const bounce = [0, 1, -.46, .21, -.08, 0];
  const swags = Array.from(board.querySelectorAll('.garland-string'));
  const charms = Array.from(board.querySelectorAll('.garland-charm'));
  if (direction < 0) {
    swags.reverse();
    charms.reverse();
  }
  swags.forEach((swag, i) => {
    animations.push(swag.animate(bounce.map((amount) => ({
      transform: `scaleY(${1 - amount * strength * .1})`, easing: 'ease-in-out',
    })), { duration: 1500, delay: i * 320 }));
  });
  charms.forEach((charm, i) => {
    const tilt = direction * strength * (10 + Math.random() * 6);
    animations.push(charm.animate(bounce.map((amount) => ({
      rotate: `${tilt * amount}deg`, easing: 'ease-in-out',
    })), { composite: 'add', duration: 1600 + Math.random() * 400, delay: i * 75 }));
  });
  return animations;
}

export const BoardGarland = memo(function BoardGarland({ theme, wind }: {
  theme: 'new-year' | 'valentines';
  wind: boolean;
}) {
  const active = useWallPageActive();
  const garland = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!active || !wind) return;
    const motion = window.matchMedia?.('(prefers-reduced-motion: no-preference)');
    if (!motion) return;
    let timer: number;
    let animations: Animation[] = [];
    function stop() {
      window.clearTimeout(timer);
      animations.forEach((animation) => animation.cancel());
      animations = [];
    }
    function schedule() {
      timer = window.setTimeout(() => {
        stop();
        if (garland.current) animations = gust(garland.current);
        schedule();
      }, 6000 + Math.random() * 7000);
    }
    const sync = () => {
      stop();
      if (motion.matches && !document.hidden) schedule();
    };
    sync();
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      stop();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [active, theme, wind]);
  return <div ref={garland} className="board-garland" aria-hidden="true" data-active={active} data-theme={theme}>
    {theme === 'valentines' && ['top', 'right', 'bottom', 'left'].map((side) =>
      <span className={'board-flecks flecks-' + side} key={side}>
        {flecks.map((style, i) => <i key={i} style={style} />)}
      </span>)}
    <GarlandString count={5} />
    <GarlandString count={4} />
    {theme === 'valentines' && <>
      <div className="heart-cluster"><i /><i /><i /></div>
      <div className="heart-cluster"><i /><i /><i /></div>
    </>}
  </div>;
});
