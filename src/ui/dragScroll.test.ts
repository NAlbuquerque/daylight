// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDragScroll } from './dragScroll';

describe('drag scrolling', () => {
  let panel: HTMLDivElement;
  let button: HTMLButtonElement;
  let cleanup: () => void;

  beforeEach(() => {
    panel = document.createElement('div');
    panel.style.overflowY = 'auto';
    Object.defineProperties(panel, {
      scrollHeight: { value: 400 },
      clientHeight: { value: 100 },
    });
    button = panel.appendChild(document.createElement('button'));
    document.body.append(panel);
    cleanup = installDragScroll(document);
  });

  afterEach(() => {
    cleanup();
    panel.remove();
    vi.restoreAllMocks();
  });

  function pointer(type: string, y: number, target: Element = button, pointerType = 'mouse', timeStamp = 0) {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, buttons: 1, clientY: y });
    Object.assign(event, { isPrimary: true, pointerId: 1, pointerType });
    Object.defineProperty(event, 'timeStamp', { value: timeStamp });
    target.dispatchEvent(event);
  }

  it('shows scrollbars independently until each scrolling area has been idle for 600 ms', () => {
    vi.useFakeTimers();
    try {
      panel.dispatchEvent(new Event('scroll'));
      document.dispatchEvent(new Event('scroll'));
      expect(panel.hasAttribute('data-scrolling')).toBe(true);
      vi.advanceTimersByTime(400);
      panel.dispatchEvent(new Event('scroll'));
      vi.advanceTimersByTime(200);
      expect(document.documentElement.hasAttribute('data-scrolling')).toBe(false);
      expect(panel.hasAttribute('data-scrolling')).toBe(true);
      vi.advanceTimersByTime(400);
      expect(panel.hasAttribute('data-scrolling')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('scrolls from a tab and suppresses its click only after dragging', () => {
    const onClick = vi.fn();
    button.addEventListener('click', onClick);
    const click = () => button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

    pointer('pointerdown', 90);
    pointer('pointermove', 87);
    pointer('pointerup', 87);
    click();
    expect(onClick).toHaveBeenCalledTimes(1);

    pointer('pointerdown', 90);
    pointer('pointermove', 45);
    pointer('pointerup', 45);
    click();
    expect(panel.scrollTop).toBe(45);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it.each(['mouse', 'touch'])('coasts after a %s flick and stops on the next touch', (pointerType) => {
    panel.dataset.touchScroll = '';
    const request = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(17);
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    pointer('pointerdown', 90, button, pointerType, 0);
    pointer('pointermove', 30, button, pointerType, 30);
    pointer('pointermove', 30, button, pointerType, 35);
    pointer('pointerup', 30, button, pointerType, 40);

    expect(panel.scrollTop).toBe(60);
    request.mock.calls[0][0](window.performance.now() + 16);
    expect(panel.scrollTop).toBeGreaterThan(60);
    expect(request).toHaveBeenCalledTimes(2);

    pointer('pointerdown', 30, button, 'touch', 80);
    expect(cancel).toHaveBeenCalledWith(17);
  });

  it('does not coast after a pause or a slow drag', () => {
    const request = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(17);
    pointer('pointerdown', 90, button, 'mouse', 0);
    pointer('pointermove', 30, button, 'mouse', 30);
    pointer('pointerup', 30, button, 'mouse', 130);
    pointer('pointerdown', 90, button, 'mouse', 200);
    pointer('pointermove', 30, button, 'mouse', 700);
    pointer('pointerup', 30, button, 'mouse', 710);
    expect(request).not.toHaveBeenCalled();
  });

  it('leaves native touch and input gestures alone', () => {
    pointer('pointerdown', 90, button, 'touch');
    pointer('pointermove', 30, button, 'touch');
    expect(panel.scrollTop).toBe(0);

    const slider = panel.appendChild(document.createElement('input'));
    slider.type = 'range';
    pointer('pointerdown', 90, slider);
    pointer('pointermove', 30, slider);
    expect(panel.scrollTop).toBe(0);
  });
});
