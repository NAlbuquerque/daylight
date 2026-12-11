import { useEffect, useState } from 'react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import { nextCountdownChange } from './timing';

export function useCountdownTime(entries: readonly { deadline: number }[], limit: number, sample?: Date) {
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
      const visible = entries.filter(({ deadline }) => deadline > time).slice(0, limit);
      const delay = Math.min(...visible.map(({ deadline }) => nextCountdownChange(deadline - time)));
      if (Number.isFinite(delay)) timer = window.setTimeout(update, delay);
    }
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      window.clearTimeout(timer);
    };
  }, [active, entries, limit, sample]);

  return sample?.getTime() ?? now;
}
