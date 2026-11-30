import { useEffect, useState } from 'react';
import type { CalendarSnapshot } from './events';

export function useCalendar(timeZone: string, active: boolean, includeUpcoming: boolean, includeWeek: boolean): CalendarSnapshot | undefined {
  const [snapshot, setSnapshot] = useState<{ timeZone: string; value: CalendarSnapshot }>();
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const query = new URLSearchParams({ timeZone });
        if (includeWeek) query.set('week', '1');
        if (includeUpcoming) query.set('upcoming', '1');
        const response = await fetch(`/api/calendars?${query}`, {
          headers: { 'X-Daylight-Calendar': '1' },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        if (!response.ok) throw new Error('Calendar is unavailable.');
        const value = await response.json() as CalendarSnapshot;
        if (!controller.signal.aborted) setSnapshot({ timeZone, value });
      } catch {
        if (!controller.signal.aborted) {
          setSnapshot((current) => ({
            timeZone,
            value: { calendars: current?.value.calendars ?? [], data: { status: 'offline' } },
          }));
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 30_000);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [timeZone, active, includeUpcoming, includeWeek]);

  if (snapshot?.timeZone === timeZone) return snapshot.value;
  return snapshot && { calendars: snapshot.value.calendars, data: { status: 'loading' } };
}
