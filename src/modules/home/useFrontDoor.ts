import { captureDelivery, collectDelivery } from './camera';
import type { DoorStatus } from './types';
import { useCallback, useEffect, useState } from 'react';

const endpoint = '/api/home-assistant';

export function useFrontDoor(active: boolean, mockDeliveryAt?: number) {
  const [configFailed, setConfigFailed] = useState(false);
  const [config, setConfig] = useState<{ enabled: boolean; doorbell: boolean }>();
  const [status, setStatus] = useState<DoorStatus>(() => ({
    sensors: {},
    delivery: !active && mockDeliveryAt ? { at: mockDeliveryAt, notice: mockDeliveryAt, image: false } : undefined,
  }));
  const [error, setError] = useState<number>();
  const [view, setView] = useState<{ ringing: boolean }>();
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let retry: number | undefined;
    async function load() {
      try {
        const response = await fetch(endpoint + '?camera-config', {
          headers: { 'X-Daylight-Home': '1' }, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
        });
        if (response.status === 403) {
          if (!controller.signal.aborted) setConfigFailed(true);
          return;
        }
        if (!response.ok) throw new Error();
        const settings = await response.json();
        if (!controller.signal.aborted) setConfig(settings);
      } catch {
        if (!controller.signal.aborted) {
          setConfigFailed(true);
          retry = window.setTimeout(load, 10_000);
        }
      }
    }
    void load();
    return () => { controller.abort(); window.clearTimeout(retry); };
  }, [active]);
  useEffect(() => {
    if (!active || !config?.doorbell) return;
    const events = new EventSource(endpoint + '?doorbell');
    events.addEventListener('ring', () => setView((current) => current?.ringing === false ? current : { ringing: true }));
    events.addEventListener('door', (event) => setStatus(JSON.parse(event.data)));
    events.onerror = () => setStatus(current => ({ ...current, offline: true, sensors: {} }));
    return () => events.close();
  }, [active, config]);
  useEffect(() => {
    if (!view?.ringing) return;
    const timer = window.setTimeout(() => setView(undefined), 30_000);
    return () => window.clearTimeout(timer);
  }, [view]);
  const at = status.delivery?.at;
  const capture = status.delivery?.capture && !status.delivery.image && at;
  useEffect(() => {
    if (active && capture && window.RTCPeerConnection && 'requestVideoFrameCallback' in HTMLVideoElement.prototype) {
      return captureDelivery(capture);
    }
  }, [active, capture]);
  const open = useCallback(() => setView({ ringing: false }), []);
  const collect = async () => {
    if (!at) return;
    setError(undefined);
    try {
      if (active) await collectDelivery(at);
      setStatus(current => current.delivery?.at === at ? { ...current, delivery: null } : current);
    } catch { setError(at); }
  };
  const configStatus = config ? 'ready' : configFailed ? 'offline' : 'loading';
  return { configStatus, view, status, collect, failed: !!at && error === at, open: config?.enabled || (!active && mockDeliveryAt) ? open : undefined, close: () => setView(undefined) };
}
