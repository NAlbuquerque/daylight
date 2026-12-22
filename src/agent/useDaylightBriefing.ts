import { isBriefing, type BriefingTip } from './tips';
import { formatTime } from '../lib/format';
import { useEffect, useMemo, useRef, useState } from 'react';
import { todayBriefing, type BriefingSources } from './briefing';

const headers = { 'X-Daylight-Briefing': '1', 'Content-Type': 'application/json' };

export function useDaylightBriefing(time: Date, sources: BriefingSources, active: boolean) {
  const { preferences, settings, weather, calendar, meals, countdowns } = sources;
  const now = time.getTime();
  const { lines, hourly, revision } = useMemo(() => todayBriefing(new Date(now), {
    preferences, settings, weather, calendar, meals, countdowns,
  }), [now, preferences, settings, weather, calendar, meals, countdowns]);
  const [enabled, setEnabled] = useState(false);
  const [result, setResult] = useState<{ revision: string; summary?: BriefingTip[]; preparedAt?: number }>();
  const key = active && enabled && lines.length > 1 ? revision : '';
  // A delayed refresh needs the latest details without restarting on every weather poll.
  const details = useRef<string[]>([]);
  useEffect(() => { details.current = [...lines, ...hourly.map(hour => hour.line)]; }, [lines, hourly]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void fetch('/api/briefing', { headers, signal: controller.signal })
      .then(response => response.ok && response.json())
      .then(data => { if (!controller.signal.aborted) setEnabled(!!data?.enabled); })
      .catch(() => { /* Local details remain available. */ });
    return () => controller.abort();
  }, [active]);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    // Let the independently refreshed calendar, meals and forecast settle first.
    let failures = 0;
    let timer = window.setTimeout(prepare, 3000);
    async function prepare() {
      let cooldown: number | undefined;
      try {
        const response = await fetch('/api/briefing', {
          method: 'POST', headers, body: JSON.stringify({ revision: key, lines: details.current }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25_000)]),
        });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (response.ok && isBriefing(data.summary)) {
          setResult({ revision: key, summary: data.summary, preparedAt: data.preparedAt });
          return;
        }
        if (response.status === 429) cooldown = Math.max(3000, data.retryMs || 300_000);
      } catch { /* Keep local details available and retry once for this revision. */ }
      if (!controller.signal.aborted) {
        setResult({ revision: key });
        if (cooldown || ++failures === 1) timer = window.setTimeout(prepare, cooldown ?? 300_000);
      }
    }
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [key]);

  const current = result?.revision === key ? result : undefined;
  return { lines, hourly, summary: current?.summary, preparing: !!key && !current,
    preparedAt: current?.preparedAt ? formatTime(new Date(current.preparedAt), preferences) : undefined };
}
