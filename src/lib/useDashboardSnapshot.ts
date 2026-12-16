import { useState } from 'react';

// A single display-only fallback per feed. Explicit access and configuration
// changes discard it immediately. Age is checked on refresh, without a timer.
export function useDashboardSnapshot<T extends { status: string }>(value: T | undefined, maxAgeMs: number) {
  const [last, setLast] = useState<{ value: T; expires: number }>();
  if (value?.status === 'ready') {
    if (last?.value !== value) setLast({ value, expires: Date.now() + maxAgeMs });
  } else if (last) {
    if ((value?.status === 'offline' || value?.status === 'unavailable') && Date.now() < last.expires) {
      return last.value;
    }
    setLast(undefined);
  }
  return value;
}
