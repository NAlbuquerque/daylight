import { useCallback, useEffect, useRef, useState } from 'react';

export function useAdminAccess(requiresPin?: boolean) {
  const [configured, setConfigured] = useState<boolean>();
  const [unlocked, setUnlocked] = useState(false);
  const [pinEntry, setPinEntry] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const pendingAction = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const response = await fetch('/api/access', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) });
        if (!response.ok) throw new Error('Access information unavailable.');
        const access = await response.json();
        if (!controller.signal.aborted) {
          setConfigured(access.configured === true);
          setUnlocked(access.unlocked === true);
        }
      } catch {
        if (!controller.signal.aborted) retry = setTimeout(check, 5000);
      }
    }
    void check();
    return () => { controller.abort(); clearTimeout(retry); };
  }, []);

  const requestUnlock = useCallback((action?: () => void) => {
    pendingAction.current = action;
    setError('');
    setPinEntry('');
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  function authorize(action: () => void, force = false) {
    if (force) setUnlocked(false);
    if (force || ((requiresPin ?? configured) && !unlocked)) requestUnlock(action);
    else action();
  }

  function clearPrompt() {
    pendingAction.current = undefined;
    setPinEntry('');
  }

  async function changeAccess(action: 'unlock' | 'lock') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/access', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'unlock' ? { action, pin: pinEntry } : { action }),
        signal: AbortSignal.timeout(5000),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not change the lock.');
      setUnlocked(result.unlocked === true);
      if (action === 'unlock') {
        setConfigured(true);
        const next = pendingAction.current;
        pendingAction.current = undefined;
        dialog.current?.close();
        next?.();
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not change the lock.');
    } finally {
      setPinEntry('');
      setBusy(false);
    }
  }

  return {
    admin: {
      configured: requiresPin ?? configured ?? false,
      unlocked, requestUnlock, authorize,
      lock: () => { void changeAccess('lock'); },
      error: dialog.current?.open ? '' : error,
    },
    checked: configured !== undefined,
    setUnlocked,
    prompt: { dialog, clearPrompt, pinEntry, setPinEntry, busy, error, unlock: () => { void changeAccess('unlock'); } },
  };
}

export type AdminControls = ReturnType<typeof useAdminAccess>['admin'];
