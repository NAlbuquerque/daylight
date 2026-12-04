// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { LetterBoard } from './LetterBoard';

it('previews appearance without saving until Done and discards changes on Cancel', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const onChange = vi.fn();
  const button = (name: string) => Array.from(container.querySelectorAll('button')).find((el) =>
    el.getAttribute('aria-label') === name || el.textContent === name)!;
  const finish = () => container.querySelector<HTMLSelectElement>('select[aria-label="Border finish"]')!;
  const board = () => container.querySelector('.letter-board-view')!;
  function choose(value: string) {
    act(() => { finish().value = value; finish().dispatchEvent(new Event('change', { bubbles: true })); });
  }

  try {
    act(() => root.render(<LetterBoard settings={{ message: 'A long message', fontSize: 120, borderWidth: 65 }} canEdit onChange={onChange} />));
    act(() => button('Edit letter board').click());
    expect(container.querySelector<HTMLInputElement>('[aria-label="Font size"]')?.value).toBe('120');
    expect(container.querySelector<HTMLInputElement>('[aria-label="Border thickness"]')?.value).toBe('65');
    const field = container.querySelector('textarea')!;
    field.setSelectionRange(2, 6);
    act(() => button('Q').click());
    expect(field.value).toBe('A Q message');
    act(() => button('Backspace').click());
    expect(field.value).toBe('A  message');
    act(() => button('New line').click());
    expect(field.value).toBe('A \n message');
    choose('black');
    expect(board().getAttribute('data-board-finish')).toBe('black');
    expect(onChange).not.toHaveBeenCalled();
    act(() => button('Cancel').click());
    expect(board().getAttribute('data-board-finish')).toBe('original');
    act(() => button('Edit letter board').click());
    choose('dark');
    act(() => button('Done').click());
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ message: 'A long message', fontSize: 120, borderWidth: 65, borderFinish: 'dark' });
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
