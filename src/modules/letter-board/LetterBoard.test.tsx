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
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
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
    palette.getBoundingClientRect = () => new DOMRect(176, 0, 200, 100);
    act(() => grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })));
    expect(palette.style.getPropertyValue('--palette-y')).toBe('24px');
    expect(palette.contains(button('Done'))).toBe(true);
    act(() => button('Board appearance').click());
    expect(palette.contains(button('Black'))).toBe(true);
    expect(palette.style.getPropertyValue('--palette-x')).toBe('88%');
    expect(container.querySelector<HTMLInputElement>('[aria-label="Font size"]')?.value).toBe('120');
    expect(container.querySelector<HTMLInputElement>('[aria-label="Border thickness"]')?.value).toBe('65');
    act(() => button('Touch keyboard').click());
    const field = palette.querySelector('textarea')!;
    expect(palette.style.getPropertyValue('--palette-y')).toBe('24px');
    expect(field.hidden).toBe(true);
    expect(field.rows).toBe(4);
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
    act(() => button('Warm white bulbs').click());
    expect(board().getAttribute('data-board-finish')).toBe('warm-white-lights');
    expect(board().querySelectorAll('.board-string')).toHaveLength(4);
    for (const label of ['Multicolor LEDs', 'Warm white LEDs']) {
      act(() => button(label).click());
      expect(button(label).getAttribute('aria-pressed')).toBe('true');
      expect(board().querySelector('.board-wire')?.getAttribute('data-led')).toBe('true');
    }
    act(() => button('Multicolor bulbs').click());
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

function mountEditor() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const onChange = vi.fn();
  const click = (name: string) => act(() => {
    const button = Array.from(container.querySelectorAll('button')).find((el) => !el.closest('[hidden]')
      && (el.getAttribute('aria-label') === name || el.textContent?.trim() === name));
    if (!button) throw new Error('No visible button named ' + name);
    button.click();
  });
  function cleanup() {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
  return { container, root, onChange, click, cleanup };
}

it('loads a saved design including symbols without nesting the preset library', () => {
  const { container, root, onChange, click, cleanup } = mountEditor();
  try {
    act(() => root.render(<LetterBoard settings={{ message: 'Hi', fontSize: 110 }} canEdit onChange={onChange} />));
    click('Show edit control');
    click('Edit letter board');
    click('Touch keyboard');
    click('Show symbols');
    click('♫');
    click('Move cursor left');
    expect(container.querySelector('textarea')?.selectionStart).toBe(2);
    click('Move cursor right');
    expect(container.querySelector('textarea')?.selectionStart).toBe(3);
    expect(container.querySelectorAll('.letter-board-key-actions button')).toHaveLength(6);
    click('♥');
    click('★');
    expect(container.querySelector('textarea')?.value).toBe('Hi♫♥★');
    click('Backspace');
    click('Backspace');
    click('Board appearance');
    click('Warm gray felt');
    expect(container.querySelector('.letter-board-view')?.getAttribute('data-font-color')).toBe('black');
    click('White letters');
    click('Black letters');
    click('Rustic white');
    click('Skinny');
    click('Board presets');
    expect(container.textContent).toContain('No saved boards yet');
    click('Save a copy');
    const name = container.querySelector<HTMLInputElement>('input[maxlength]')!;
    expect(name.closest('[hidden]')).toBeNull();
    expect(document.activeElement).toBe(name);
    click('Y');
    click('Move cursor left');
    click('M');
    click('X');
    click('Backspace');
    click('Move cursor right');
    expect(name.selectionStart).toBe(2);
    expect(name.value).toBe('MY');
    expect(container.querySelector('textarea')?.value).toBe('Hi♫');
    click('Save');
    expect(container.querySelector('.letter-board-preview strong')?.textContent).toBe('MY');
    click('Touch keyboard');
    click('Backspace');
    click('Board appearance');
    click('Felt');
    click('White letters');
    click('Black');
    click('Typewriter');
    click('Board presets');
    expect(container.textContent).not.toContain('No saved boards yet');
    click('Load MY');
    click('Replace');
    expect(container.querySelector('.letter-board-view')?.getAttribute('data-board-font')).toBe('skinny');
    expect(onChange).not.toHaveBeenCalled();
    click('Done');
    const board = { message: 'Hi♫', fontSize: 110, font: 'skinny', fontColor: 'black', style: 'warm-gray', borderFinish: 'rustic' };
    expect(onChange).toHaveBeenCalledExactlyOnceWith({
      ...board, presets: [{ id: expect.any(String), name: 'MY', board }],
    });
  } finally {
    cleanup();
  }
});

it('collapses the message and edits a saved board in place without changing the live board', () => {
  const { container, root, onChange, click, cleanup } = mountEditor();
  const preset = { id: '0123456789abcdef', name: 'Party', board: { message: 'HELLO\nALL' } };
  const settings = { message: 'Current', borderWidth: 75, presets: [preset] };
  try {
    act(() => root.render(<LetterBoard settings={settings} canEdit onChange={onChange} />));
    click('Show edit control');
    click('Edit letter board');
    click('Touch keyboard');
    expect(container.querySelector('textarea')?.hidden).toBe(true);
    click('Board message');
    click('Board presets');
    expect(container.querySelector('.letter-board-preview span')?.textContent).toBe(preset.board.message);
    click('Edit Party');
    expect(container.querySelector('textarea')?.hidden).toBe(false);
    click('X');
    click('Cancel');
    expect(container.querySelector('.letter-board-preview span')?.textContent).toBe(preset.board.message);
    click('Edit Party');
    click('!');
    const name = container.querySelector<HTMLInputElement>('input[maxlength]')!;
    act(() => name.focus());
    name.setSelectionRange(0, name.value.length);
    click('A');
    click('Board appearance');
    click('Tan felt');
    click('Save');
    expect(container.querySelector('.letter-board-preview span')?.textContent).toBe('HELLO\nALL!');
    expect(container.querySelector('textarea')?.value).toBe('Current');
    expect(onChange).not.toHaveBeenCalled();
    click('Done');
    expect(onChange).toHaveBeenCalledExactlyOnceWith({
      ...settings, presets: [{ id: preset.id, name: 'A', board: { message: 'HELLO\nALL!', style: 'tan' } }],
    });
  } finally {
    cleanup();
  }
});

it('keeps the name target across panels and guards deletion and discard until confirmed', () => {
  const { container, root, onChange, click, cleanup } = mountEditor();
  const preset = { id: '0123456789abcdef', name: 'Party', board: { message: 'Hello' } };
  const settings = { message: 'Current', presets: [preset] };
  try {
    act(() => root.render(<LetterBoard settings={settings} screenSaverIds={[preset.id]} canEdit onChange={onChange} />));
    click('Show edit control');
    click('Edit letter board');
    click('Touch keyboard');
    click('Save a copy');
    const name = container.querySelector<HTMLInputElement>('input[maxlength]')!;
    expect(name.value).toBe('Current');
    click('A');
    click('Board appearance');
    click('Touch keyboard');
    click('B');
    expect(name.value).toBe('AB');
    expect(container.querySelector('textarea')?.value).toBe('Current');
    click('Save');
    click('Delete Party');
    expect(container.textContent).toContain('screen saver will switch to the current board');
    click('Keep');
    click('Delete Party');
    click('Delete');
    expect(container.querySelectorAll('.letter-board-preview')).toHaveLength(1);
    click('Cancel');
    expect(container.textContent).toContain('Discard all edits?');
    click('Keep editing');
    expect(onChange).not.toHaveBeenCalled();
    click('Done');
    expect(onChange).toHaveBeenCalledExactlyOnceWith({
      message: 'Current', presets: [{ id: expect.any(String), name: 'AB', board: { message: 'Current' } }],
    });
  } finally {
    cleanup();
  }
});

it('reports line limits, supports replacing all text and keeps the starting revision for a board conflict', () => {
  const { container, root, onChange, click, cleanup } = mountEditor();
  try {
    const message = 'A'.repeat(20);
    act(() => root.render(<LetterBoard settings={{ message }} revision={8} canEdit onChange={onChange} />));
    click('Show edit control');
    click('Edit letter board');
    click('Touch keyboard');
    click('B');
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Line 1');
    click('Select all');
    click('C');
    expect(container.querySelector('textarea')?.value).toBe('C');
    act(() => root.render(<LetterBoard settings={{ message: 'From another screen' }} revision={9} canEdit onChange={onChange} />));
    expect(container.textContent).toContain('Another screen changed the board');
    click('Done');
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ message: 'C' }, 8);
  } finally {
    cleanup();
  }
});
