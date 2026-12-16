import { useEffect, useRef, useState } from 'react';
import { initialRetryMs, useInitialRetry } from '../../lib/useInitialRetry';
import type { HomeSnapshot, ThermostatHistory } from './types';

const endpoint = '/api/home-assistant';
const headers = { 'X-Daylight-Home': '1' };

export function useHomeAssistant(active: boolean) {
  const [snapshot, setSnapshot] = useState<HomeSnapshot>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const sending = useRef(false);

  const shouldRetry = useInitialRetry();
  useEffect(() => {
    if (!active || pending) return;
    const controller = new AbortController();
    let timer: number | undefined;
    async function refresh() {
      let next: HomeSnapshot;
      try {
        const response = await fetch(endpoint, {
          headers, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
        });
        next = response.status === 401 || response.status === 403
          ? { status: 'wall-only' } : await response.json() as HomeSnapshot;
      } catch {
        next = { status: 'offline' };
      }
      if (controller.signal.aborted) return;
      if (shouldRetry(next.status === 'offline')) {
        timer = window.setTimeout(refresh, initialRetryMs);
        return;
      }
      setSnapshot(next);
      if (next.status === 'ready' || next.status === 'offline') timer = window.setTimeout(refresh, 15_000);
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [active, pending, shouldRetry]);

  async function setLights(ids: string[], on: boolean) {
    if (sending.current || !ids.length) return;
    sending.current = true;
    setPending(true);
    setError('');
    try {
      const query = new URLSearchParams({ action: on ? 'on' : 'off' });
      for (const id of ids) query.append('light', id);
      const response = await fetch(`${endpoint}?${query}`, { method: 'POST', headers, signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error('Light command failed');
      const next = await response.json() as HomeSnapshot;
      setSnapshot(next);
    } catch {
      setError('Could not update the lights. Try again.');
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  return { snapshot, pending, error, setLights };
}

export function useThermostatHistory(id: string | undefined, active: boolean) {
  const [history, setHistory] = useState<{ id: string; data: ThermostatHistory | null }>();

  useEffect(() => {
    if (!active || !id) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ 'thermostat-history': id });
    let timer: number | undefined;
    async function refresh() {
      let data: ThermostatHistory | null = null;
      try {
        const response = await fetch(`${endpoint}?${query}`, {
          headers, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6_000)]),
        });
        if (response.ok) data = await response.json() as ThermostatHistory;
      } catch { /* Retry on the next refresh. */ }
      if (controller.signal.aborted || !id) return;
      setHistory({ id, data });
      timer = window.setTimeout(refresh, data ? 5 * 60_000 : 60_000);
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [active, id]);

  return history?.id === id ? history?.data : undefined;
}
