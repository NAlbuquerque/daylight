import { Panel } from '../ui/Panel';
import { useEffect, useState } from 'react';
import type { RegionalPreferences } from '../domain/dashboard';
import { formatClock } from '../lib/format';

function currentMinute() {
  return Math.floor(Date.now() / 60_000);
}

export function Clock({ preferences, sampleTime }: { preferences: RegionalPreferences; sampleTime?: Date }) {
  const [minute, setMinute] = useState(currentMinute);

  useEffect(() => {
    if (sampleTime) return;
    const timer = window.setInterval(() => setMinute(currentMinute()), 1000);
    return () => window.clearInterval(timer);
  }, [sampleTime]);

  const date = sampleTime ?? new Date(minute * 60_000);
  const display = formatClock(date, preferences);
  return (
    <Panel as="article" className="module clock" aria-label="Clock">
      <time className="clock-time" dateTime={date.toISOString()} aria-label={display.label}>
        <span className="clock-digits" aria-hidden="true">{display.time}</span>
        {display.period ? <span className="clock-period" aria-hidden="true">{display.period}</span> : null}
      </time>
      <p className="clock-date">{display.date}</p>
    </Panel>
  );
}
