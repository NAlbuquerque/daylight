import { Panel } from '../ui/Panel';
import { useClockTime } from '../lib/useClockTime';
import type { RegionalPreferences } from '../domain/dashboard';
import { formatClock } from '../lib/format';

export function Clock({ preferences, sampleTime }: { preferences: RegionalPreferences; sampleTime?: Date }) {
  const date = useClockTime(sampleTime);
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
