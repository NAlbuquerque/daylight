import { useEffect, useState } from 'react';

const endpoint = '/api/home-assistant';

export function useFrontDoor(active: boolean) {
  const [config, setConfig] = useState<{ enabled: boolean; doorbell: boolean }>();
  const [view, setView] = useState<{ ringing: boolean }>();
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void fetch(endpoint + '?camera-config', { headers: { 'X-Daylight-Home': '1' }, signal: controller.signal })
      .then(async (response) => {
        if (response.ok && !controller.signal.aborted) setConfig(await response.json());
      }).catch(() => {});
    return () => controller.abort();
  }, [active]);
  useEffect(() => {
    if (!active || !config?.doorbell) return;
    const events = new EventSource(endpoint + '?doorbell');
    events.addEventListener('ring', () => setView((current) => current?.ringing === false ? current : { ringing: true }));
    return () => events.close();
  }, [active, config]);
  useEffect(() => {
    if (!view?.ringing) return;
    const timer = window.setTimeout(() => setView(undefined), 30_000);
    return () => window.clearTimeout(timer);
  }, [view]);
  return { view, open: config?.enabled ? () => setView({ ringing: false }) : undefined, close: () => setView(undefined) };
}
