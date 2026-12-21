import { useEffect, useState } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import { countdownDisplay } from './timing';

export function useCountdownTime(entries: readonly { event: { startsAt: string }; deadline: number; expiresAt: number }[],
  limit: number, timeZone: string, sample?: Date) {
  const [now, setNow] = useState(Date.now);
  const active = useWallPageActive();

  useEffect(() => {
    if (!active || sample || !entries.length) return;
    let timer: number;
    function update() {
      window.clearTimeout(timer);
      if (document.hidden) return;

      const time = Date.now();
      setNow(time);
      const visible = entries.filter(({ expiresAt }) => expiresAt > time).slice(0, limit);
      const delay = Math.min(...visible.map(({ event, deadline, expiresAt }) =>
        deadline > time ? countdownDisplay(event.startsAt, deadline, time, timeZone).delay : expiresAt - time));
      if (Number.isFinite(delay)) timer = window.setTimeout(update, delay);
    }
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      window.clearTimeout(timer);
    };
  }, [active, entries, limit, timeZone, sample]);

  return sample?.getTime() ?? now;
}
