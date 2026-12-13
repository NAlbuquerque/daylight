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
  const board = () => container.querySelector('.letter-board-view')!;

  try {
    act(() => root.render(<LetterBoard settings={{ message: 'A long message', fontSize: 120, borderWidth: 65 }} canEdit onChange={onChange} />));
    expect(button('Edit letter board').hidden).toBe(true);
    act(() => button('Show edit control').click());
    expect(button('Edit letter board').hidden).toBe(false);
    act(() => button('Edit letter board').click());
    const grip = button('Move editing palette');
    const palette = grip.closest('form')!;
    palette.parentElement!.getBoundingClientRect = () => new DOMRect(0, 0, 400, 600);
    palette.getBoundingClientRect = () => new DOMRect(200, 0, 200, 100);
    act(() => grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })));
    expect(palette.style.getPropertyValue('--palette-x')).toBe('88%');
    expect(palette.contains(button('Done'))).toBe(true);
    act(() => button('Board appearance').click());
    expect(palette.contains(button('Black'))).toBe(true);
    expect(palette.style.getPropertyValue('--palette-x')).toBe('88%');
    expect(container.querySelector<HTMLInputElement>('[aria-label="Font size"]')?.value).toBe('120');
    expect(container.querySelector<HTMLInputElement>('[aria-label="Border thickness"]')?.value).toBe('65');
    act(() => button('Touch keyboard').click());
    const field = palette.querySelector('textarea')!;
    field.setSelectionRange(2, 6);
    act(() => button('Q').click());
    expect(field.value).toBe('A Q message');
    act(() => button('Backspace').click());
    expect(field.value).toBe('A  message');
    act(() => button('New line').click());
    expect(field.value).toBe('A \n message');
    act(() => button('Board appearance').click());
    act(() => button('Candy cane').click());
    expect(board().getAttribute('data-board-finish')).toBe('candy-cane');
    act(() => button('Black').click());
    expect(button('Black').getAttribute('aria-pressed')).toBe('true');
    expect(board().getAttribute('data-board-finish')).toBe('black');
    expect(onChange).not.toHaveBeenCalled();
    act(() => button('Cancel').click());
    expect(board().getAttribute('data-board-finish')).toBe('original');
    expect(button('Edit letter board').hidden).toBe(true);
    act(() => button('Show edit control').click());
    act(() => button('Edit letter board').click());
    act(() => button('Board appearance').click());
    act(() => button('Christmas lights').click());
    expect(board().getAttribute('data-board-finish')).toBe('christmas-lights');
    act(() => button('Done').click());
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ message: 'A long message', fontSize: 120, borderWidth: 65, borderFinish: 'christmas-lights' });
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it('moves a letter across rows and inserts a keyboard character at the drop point', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const onChange = vi.fn();
  const button = (name: string) => Array.from(container.querySelectorAll('button')).find((el) =>
    el.getAttribute('aria-label') === name || el.textContent === name)!;
  const hitTest = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');

  try {
    act(() => root.render(<LetterBoard settings={{ message: 'AB\nCD' }} canEdit onChange={onChange} />));
    act(() => button('Show edit control').click());
    act(() => button('Edit letter board').click());
    const felt = container.querySelector<HTMLElement>('.letter-board-felt')!;
    const [firstRow, secondRow] = felt.querySelectorAll<HTMLElement>('[data-line-end]');
    const [letterA, letterB, letterC, letterD] = felt.querySelectorAll<HTMLElement>('[data-letter-start]');
    felt.setPointerCapture = vi.fn();
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => secondRow });
    firstRow.getBoundingClientRect = () => new DOMRect(0, 0, 30, 10);
    secondRow.getBoundingClientRect = () => new DOMRect(0, 20, 30, 10);
    [letterA, letterB, letterC, letterD].forEach((element, index) => {
      element.getBoundingClientRect = () => new DOMRect(index % 2 * 10, index < 2 ? 0 : 20, 10, 10);
    });
    const pointer = (target: HTMLElement, name: string, clientX: number, clientY: number) => {
      const event = new MouseEvent(name, { bubbles: true, clientX, clientY });
      target.dispatchEvent(Object.assign(event, { isPrimary: true, pointerId: 1 }));
    };

    act(() => pointer(letterB, 'pointerdown', 15, 5));
    expect(felt.querySelector('.letter-board-drag-letter')).toBeNull();
    act(() => pointer(felt, 'pointermove', 23, 25));
    expect(felt.querySelector('.letter-board-drag-letter')?.textContent).toBe('B');
    expect(felt.style.getPropertyValue('--drag-letter-x')).toBe('23px');
    act(() => pointer(felt, 'pointermove', 25, 25));
    expect(felt.style.getPropertyValue('--drag-letter-x')).toBe('25px');
    act(() => pointer(felt, 'pointerup', 25, 25));
    expect(felt.querySelector('.letter-board-drag-letter')).toBeNull();
    const field = container.querySelector('textarea')!;
    expect(field.value).toBe('A\nCDB');
    expect(field.parentElement?.hidden).toBe(true);

    act(() => button('Touch keyboard').click());
    act(() => button('Q').click());
    expect(field.value).toBe('A\nCDBQ');
    expect(onChange).not.toHaveBeenCalled();
    act(() => button('Done').click());
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ message: 'A\nCDBQ' });
  } finally {
    if (hitTest) Object.defineProperty(document, 'elementFromPoint', hitTest);
    else Reflect.deleteProperty(document, 'elementFromPoint');
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
