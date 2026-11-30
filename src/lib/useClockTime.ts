import { useEffect, useState } from 'react';

function currentMinute() {
  return Math.floor(Date.now() / 60_000);
}

export function useClockTime(sampleTime?: Date) {
  const [minute, setMinute] = useState(currentMinute);
  useEffect(() => {
    if (sampleTime) return;
    const update = () => setMinute(currentMinute());
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [sampleTime]);
  return sampleTime ?? new Date(minute * 60_000);
}
