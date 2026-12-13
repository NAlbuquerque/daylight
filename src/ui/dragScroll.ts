const localGesture = 'input, select, textarea, [contenteditable], [role="slider"], [draggable="true"], [data-wall-swipe="local"], .calendar-filters, .size-wide .weather-window, .arranging .module-content';
const momentumDecayMs = 180;
const flickWindowMs = 80;
const minimumSpeed = 0.18;
const scrollableOverflow = /^(auto|scroll|overlay)$/;

export function scrollTargets(target: Element) {
  let horizontal: HTMLElement | undefined;
  let vertical: HTMLElement | undefined;
  for (let element: Element | null = target; element; element = element.parentElement) {
    if (!(element instanceof HTMLElement)) continue;
    const style = getComputedStyle(element);
    if (!horizontal && element.scrollWidth > element.clientWidth && scrollableOverflow.test(style.overflowX || style.overflow)) {
      horizontal = element;
    }
    if (!vertical && element.scrollHeight > element.clientHeight && scrollableOverflow.test(style.overflowY || style.overflow)) {
      vertical = element;
    }
    if ((horizontal && vertical) || element.matches('dialog[open]')) break;
  }
  return { horizontal, vertical };
}

// Mouse-style touch works throughout the kiosk. Opted-in panels also handle direct touch.
export function installDragScroll(root: Document) {
  const window = root.defaultView;
  if (!window) return () => {};
  const view = window;
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  const scrollbarTimers = new Map<Element, number>();
  // Capture native, keyboard and momentum scrolling, including nested lists.
  root.addEventListener('scroll', (event) => {
    const target = event.target === root ? root.documentElement : event.target;
    if (!(target instanceof Element)) return;
    const timer = scrollbarTimers.get(target);
    if (timer === undefined) target.setAttribute('data-scrolling', '');
    else view.clearTimeout(timer);
    scrollbarTimers.set(target, view.setTimeout(() => {
      target.removeAttribute('data-scrolling');
      scrollbarTimers.delete(target);
    }, 600));
  }, { ...options, passive: true });

  let gesture: {
    pointer: number;
    touch: boolean;
    x: number;
    y: number;
    startedAt: number;
    targets: ReturnType<typeof scrollTargets>;
    drag?: { element: HTMLElement; axis: 'horizontal' | 'vertical'; start: number; position: number; sampledAt: number; velocity: number };
  } | undefined;
  let suppressClick = false;
  let frame: number | undefined;

  function stopMomentum() {
    if (frame !== undefined) view.cancelAnimationFrame(frame);
    frame = undefined;
  }

  function coast(drag: NonNullable<NonNullable<typeof gesture>['drag']>) {
    const { element, axis } = drag;
    const offset = axis === 'horizontal' ? 'scrollLeft' : 'scrollTop';
    let position = element[offset];
    let velocity = drag.velocity;
    let lastTime = view.performance.now();
    function step(time: number) {
      frame = undefined;
      if (!element.isConnected || element.closest('[inert]')) return;
      const elapsed = Math.max(0, time - lastTime);
      lastTime = time;
      const decay = Math.exp(-elapsed / momentumDecayMs);
      position += velocity * momentumDecayMs * (1 - decay);
      velocity *= decay;
      const limit = axis === 'horizontal'
        ? element.scrollWidth - element.clientWidth
        : element.scrollHeight - element.clientHeight;
      element[offset] = Math.max(0, Math.min(limit, position));
      if (position > 0 && position < limit && Math.abs(velocity) >= 0.02) {
        frame = view.requestAnimationFrame(step);
      }
    }
    frame = view.requestAnimationFrame(step);
  }

  root.addEventListener('wheel', stopMomentum, options);
  root.addEventListener('keydown', stopMomentum, options);

  root.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) return;
    stopMomentum();
    gesture = undefined;
    suppressClick = false;
    if (event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!(event.target instanceof Element) || event.target.closest(localGesture)) return;
    const touch = event.pointerType === 'touch';
    if (event.pointerType !== 'mouse' && !(touch && event.target.closest('[data-touch-scroll]'))) return;
    const targets = scrollTargets(event.target);
    if (targets.horizontal || targets.vertical) {
      gesture = { pointer: event.pointerId, touch, x: event.clientX, y: event.clientY, startedAt: event.timeStamp, targets };
    }
  }, options);

  root.addEventListener('pointermove', (event) => {
    if (!gesture || gesture.pointer !== event.pointerId) return;
    if (!gesture.touch && !(event.buttons & 1)) {
      gesture = undefined;
      return;
    }
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.drag) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      const axis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
      const element = gesture.targets[axis];
      if (!element) {
        gesture = undefined;
        return;
      }
      const start = axis === 'horizontal' ? element.scrollLeft : element.scrollTop;
      gesture.drag = { element, axis, start, position: start, sampledAt: gesture.startedAt, velocity: 0 };
      suppressClick = true;
      element.setPointerCapture?.(event.pointerId);
    }
    const drag = gesture.drag;
    const { element, axis, start } = drag;
    const offset = axis === 'horizontal' ? 'scrollLeft' : 'scrollTop';
    element[offset] = start - (axis === 'horizontal' ? dx : dy);
    const elapsed = event.timeStamp - drag.sampledAt;
    if (element[offset] !== drag.position) {
      const speed = (element[offset] - drag.position) / Math.max(8, elapsed);
      drag.velocity = Math.max(-3, Math.min(3, speed));
      drag.position = element[offset];
      drag.sampledAt = event.timeStamp;
    }
    event.preventDefault();
    event.stopPropagation();
  }, options);

  // Keep emulated mouse and direct touch drags local while scrolling a panel.
  root.addEventListener('mousemove', (event) => {
    if (gesture && !gesture.touch) event.stopImmediatePropagation();
  }, options);
  root.addEventListener('touchmove', (event) => {
    if (gesture?.touch && event.touches.length === 1) event.stopImmediatePropagation();
  }, { ...options, passive: true });

  const finish = (event: PointerEvent) => {
    if (gesture?.pointer !== event.pointerId) return;
    const { drag } = gesture;
    gesture = undefined;
    if (event.type === 'pointerup' && drag && event.timeStamp - drag.sampledAt <= flickWindowMs
      && Math.abs(drag.velocity) >= minimumSpeed && !view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      coast(drag);
    }
  };
  root.addEventListener('pointerup', finish, options);
  root.addEventListener('pointercancel', finish, options);
  root.addEventListener('lostpointercapture', finish, options);
  root.addEventListener('selectstart', (event) => {
    if (gesture) event.preventDefault();
  }, options);
  root.addEventListener('dragstart', (event) => {
    if (gesture) event.preventDefault();
  }, options);
  root.addEventListener('click', (event) => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, options);
  return () => {
    stopMomentum();
    listeners.abort();
    for (const [target, timer] of scrollbarTimers) {
      view.clearTimeout(timer);
      target.removeAttribute('data-scrolling');
    }
    scrollbarTimers.clear();
  };
}
