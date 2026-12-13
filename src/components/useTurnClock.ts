import { useLayoutEffect, useRef, useState } from 'react';
import { useWallPageActive } from '../lib/wallPageActivity';

export function useTurnClock(turn: readonly unknown[], seconds: number, onTimeout: () => void) {
  const active = useWallPageActive();
  const [remaining, setRemaining] = useState(seconds);
  const fill = useRef<HTMLSpanElement>(null);
  const left = useRef(0);
  const deadline = useRef(0);

  // A new board (even a restart on an empty board) gets a full turn.
  useLayoutEffect(() => {
    left.current = seconds * 1000;
    setRemaining(seconds);
  }, [turn, seconds]);

  useLayoutEffect(() => {
    if (!active || !seconds) return;
    deadline.current = performance.now() + left.current;
    // Animate the exact remaining fraction without rendering React on every frame.
    const animation = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? undefined
      : fill.current?.animate?.([
        { transform: `scaleX(${left.current / (seconds * 1000)})` },
        { transform: 'scaleX(0)' },
      ], { duration: left.current, easing: 'linear', fill: 'both' });
    let timer: number;
    function tick() {
      const ms = deadline.current - performance.now();
      if (ms <= 0) return onTimeout();
      const value = Math.ceil(ms / 1000);
      setRemaining(value);
      timer = window.setTimeout(tick, Math.ceil(ms - (value - 1) * 1000));
    }
    tick();
    return () => {
      animation?.cancel();
      window.clearTimeout(timer);
      left.current = Math.max(0, deadline.current - performance.now());
      deadline.current = 0;
    };
  }, [turn, active, seconds, onTimeout]);

  return { fill, remaining, expired: () => !!seconds && performance.now() >= deadline.current };
}
