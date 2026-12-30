// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { CalendarColor } from './CalendarColor';

it('keeps hue changes local until Done and discards canceled changes', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const { showModal, close } = HTMLDialogElement.prototype;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  const onChange = vi.fn();
  const open = () => act(() => container.querySelector('button')!.click());
  const hex = () => container.querySelector('input')!.value;
  const adjust = () => act(() => {
    container.querySelector('.react-colorful__hue [role="slider"]')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', keyCode: 39, bubbles: true }));
  });
  const click = (label: string) => act(() => {
    Array.from(container.querySelectorAll('button')).find(button => button.textContent === label)!.click();
  });

  try {
    act(() => root.render(<CalendarColor label="School color" color="#ff0000" onChange={onChange} />));
    open();
    adjust();
    expect(hex()).not.toBe('#ff0000');
    click('Cancel');
    open();
    expect(hex()).toBe('#ff0000');
    adjust();
    adjust();
    const selected = hex();
    expect(onChange).not.toHaveBeenCalled();
    click('Done');
    expect(onChange).toHaveBeenCalledExactlyOnceWith(selected);
  } finally {
    act(() => root.unmount());
    Object.assign(HTMLDialogElement.prototype, { showModal, close });
    vi.unstubAllGlobals();
  }
});
