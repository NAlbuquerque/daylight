import { useCallback, useRef } from 'react';

export const initialRetryMs = 1_000;

// Only the first completed read can extend the skeleton. Refreshes must
// publish failures immediately so previously displayed data is marked stale.
export function useInitialRetry() {
  const initial = useRef(true);
  return useCallback((failed: boolean) => {
    const retry = initial.current && failed;
    initial.current = false;
    return retry;
  }, []);
}
