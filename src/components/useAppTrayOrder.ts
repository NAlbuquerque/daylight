import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';

const storageKey = 'daylight.app-tray-order';

function loadOrder<T extends string>(defaults: readonly T[]): T[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    const known = Array.isArray(stored) ? stored.filter((id): id is T => defaults.includes(id)) : [];
    return [...new Set([...known, ...defaults])];
  } catch {
    return [...defaults];
  }
}

function persist(order: readonly string[]) {
  try { localStorage.setItem(storageKey, JSON.stringify(order)); } catch { /* Storage is optional. */ }
}

export function useAppTrayOrder<T extends string>(defaults: readonly T[], persistOrder = true) {
  const [order, setCurrentOrder] = useState(() => persistOrder ? loadOrder(defaults) : [...defaults]);
  const [dragging, setDragging] = useState<T>();
  const row = useRef<HTMLDivElement>(null);
  const currentOrder = useRef(order);
  const lastPositions = useRef(new Map<string, number>());
  const animations = useRef(new Map<HTMLElement, Animation>());
  const suppressClick = useRef(false);
  const gesture = useRef<{
    id: T; pointer: number; startX: number; startY: number; x: number; grab: number;
    timer: number; active: boolean; original: T[];
  } | null>(null);

  const slots = useCallback(() => Array.from(row.current?.querySelectorAll<HTMLElement>('[data-tray-app]') ?? []), []);

  const followPointer = useCallback(() => {
    const drag = gesture.current;
    if (!drag?.active) return;
    const slot = slots().find((item) => item.dataset.trayApp === drag.id);
    const button = slot?.querySelector('button');
    if (slot && button) {
      button.style.setProperty('--tray-drag-x', `${drag.x - drag.grab - slot.getBoundingClientRect().left}px`);
    }
  }, [slots]);

  useLayoutEffect(() => {
    for (const slot of slots()) {
      const id = slot.dataset.trayApp!;
      const button = slot.querySelector('button');
      const before = lastPositions.current.get(id);
      if (!button || before === undefined || id === dragging) continue;
      animations.current.get(button)?.cancel();
      const offset = before - slot.getBoundingClientRect().left;
      if (!offset || !button.animate) continue;
      const animation = button.animate([{ transform: `translateX(${offset}px)` }, { transform: 'none' }],
        { duration: 180, easing: 'cubic-bezier(.22,.73,.27,1)' });
      animations.current.set(button, animation);
      animation.onfinish = () => { if (animations.current.get(button) === animation) animations.current.delete(button); };
    }
    lastPositions.current.clear();
    followPointer();
  }, [order, dragging, followPointer, slots]);

  useEffect(() => () => { window.clearTimeout(gesture.current?.timer); }, []);

  function update(next: T[]) {
    if (next.every((id, index) => id === currentOrder.current[index])) return;
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      for (const slot of slots()) {
        const button = slot.querySelector('button');
        if (button) lastPositions.current.set(slot.dataset.trayApp!, button.getBoundingClientRect().left);
      }
    }
    currentOrder.current = next;
    setCurrentOrder(next);
  }

  function moveBeforeOrAfter(id: T, target: T, after: boolean) {
    const next = currentOrder.current.filter((entry) => entry !== id);
    next.splice(next.indexOf(target) + Number(after), 0, id);
    update(next);
  }

  function start(event: PointerEvent<HTMLButtonElement>, id: T) {
    if (!event.isPrimary || event.button !== 0 || gesture.current) return;
    suppressClick.current = false;
    const capture = row.current;
    const pointer = event.pointerId;
    const drag = {
      id, pointer, startX: event.clientX, startY: event.clientY, x: event.clientX,
      grab: event.clientX - event.currentTarget.getBoundingClientRect().left,
      timer: 0, active: false, original: currentOrder.current,
    };
    gesture.current = drag;
    drag.timer = window.setTimeout(() => {
      if (!capture?.setPointerCapture) return;
      try { capture.setPointerCapture(pointer); } catch { gesture.current = null; return; }
      drag.active = true;
      suppressClick.current = true;
      setDragging(id);
    }, 350);
  }

  function move(event: PointerEvent<HTMLElement>) {
    const drag = gesture.current;
    if (!drag || drag.pointer !== event.pointerId) return false;
    if (!drag.active) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 8) {
        window.clearTimeout(drag.timer);
        gesture.current = null;
      }
      return false;
    }
    drag.x = event.clientX;
    const items = slots();
    const source = items.find((item) => item.dataset.trayApp === drag.id)?.getBoundingClientRect();
    if (source) {
      const center = drag.x - drag.grab + source.width / 2;
      const movingRight = center >= source.left + source.width / 2;
      const candidates = movingRight ? [...items].reverse() : items;
      const target = candidates.find((item) => {
        const rect = item.getBoundingClientRect();
        const midpoint = rect.left + rect.width / 2;
        return movingRight ? midpoint > source.left + source.width / 2 && center > midpoint
          : midpoint < source.left + source.width / 2 && center < midpoint;
      });
      if (target) moveBeforeOrAfter(drag.id, target.dataset.trayApp as T, movingRight);
    }
    followPointer();
    return true;
  }

  function finish(pointer?: number, cancel = false) {
    const drag = gesture.current;
    if (!drag || (pointer !== undefined && pointer !== drag.pointer)) return false;
    gesture.current = null;
    window.clearTimeout(drag.timer);
    if (!drag.active) return false;
    if (cancel) update(drag.original);
    else if (persistOrder) persist(currentOrder.current);
    const capture = row.current;
    if (capture?.hasPointerCapture(drag.pointer)) capture.releasePointerCapture(drag.pointer);
    const slot = slots().find((item) => item.dataset.trayApp === drag.id);
    const button = slot?.querySelector('button');
    if (!cancel && slot && button && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      lastPositions.current.set(drag.id, drag.x - drag.grab);
    }
    button?.style.removeProperty('--tray-drag-x');
    setDragging(undefined);
    return true;
  }

  function moveByKey(id: T, direction: number, available: readonly T[]) {
    const target = available[available.indexOf(id) + direction];
    if (!target) return;
    moveBeforeOrAfter(id, target, direction > 0);
    if (persistOrder) persist(currentOrder.current);
  }

  function setOrder(next: T[]) {
    update(next);
    if (persistOrder) persist(next);
  }

  return { order, setOrder, dragging, row, start, move, finish, moveByKey, suppressClick };
}
