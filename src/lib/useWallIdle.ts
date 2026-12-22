import { useCallback, useEffect, useState } from 'react';

const activityEvents = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'click'] as const;

export function useWallIdle(delayMs: number | undefined, wakeUntil?: number) {
  const [idleDelay, setIdleDelay] = useState<number>();
  const dismiss = useCallback(() => setIdleDelay(undefined), []);
  const active = delayMs !== undefined && idleDelay === delayMs;

  useEffect(() => {
    if (delayMs === undefined) return;
    if (active && wakeUntil !== undefined && wakeUntil > Date.now()) {
      dismiss();
      return;
    }
    const delay = delayMs;
    let deadline = 0;
    let timer: number | undefined;
    let paused = true;

    function noteActivity() {
      deadline = performance.now() + delay;
    }

    function checkDeadline() {
      const remaining = deadline - performance.now();
      if (remaining > 0) timer = window.setTimeout(checkDeadline, remaining);
      else if (!document.hidden && !document.querySelector('dialog[open]:not(.wall-screen-saver)')) setIdleDelay(delay);
    }

    function sync() {
      const blocked = document.hidden || Boolean(document.querySelector('dialog[open]:not(.wall-screen-saver)'));
      if (active && blocked) setIdleDelay(undefined);
      if (blocked === paused) return;
      paused = blocked;
      window.clearTimeout(timer);
      if (!blocked && !active) {
        noteActivity();
        timer = window.setTimeout(checkDeadline, delay);
      }
    }

    function containsDialog(node: Node) {
      // A dialog can be closed after detachment, before mutation records are delivered.
      return node instanceof Element && (node.matches('dialog') || node.querySelector('dialog') !== null);
    }

    const observer = new MutationObserver((changes) => {
      if (changes.some((change) => change.type === 'attributes'
        || Array.from(change.addedNodes).some(containsDialog) || Array.from(change.removedNodes).some(containsDialog))) sync();
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    document.addEventListener('visibilitychange', sync);
    if (!active) {
      for (const event of activityEvents) document.addEventListener(event, noteActivity, { passive: true, capture: true });
    }
    sync();
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      for (const event of activityEvents) document.removeEventListener(event, noteActivity, true);
      window.clearTimeout(timer);
    };
  }, [active, delayMs, dismiss, wakeUntil]);

  // A delay change or disabling the feature also ends an active session.
  if (idleDelay !== undefined && idleDelay !== delayMs) setIdleDelay(undefined);

  return { active, dismiss };
}
