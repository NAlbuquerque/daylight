import { useEffect, useState } from 'react';
import { useWallPageActive } from './wallPageActivity';

function currentMinute() {
  return Math.floor(Date.now() / 60_000);
}

export function useClockTime(sampleTime?: Date) {
  const [minute, setMinute] = useState(currentMinute);
  const active = useWallPageActive();
  useEffect(() => {
    if (sampleTime || !active) return;
    let timer: number;
    function update() {
      const now = Date.now();
      setMinute(Math.floor(now / 60_000));
      timer = window.setTimeout(update, 60_000 - now % 60_000);
    }
    update();
    return () => window.clearTimeout(timer);
  }, [active, sampleTime]);
  return sampleTime ?? new Date(minute * 60_000);
}
