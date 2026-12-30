// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { LetterBoard } from './LetterBoard';

function choose(container: HTMLElement, label: string, value: string) {
  const select = container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(select.value).toBe(value);
}

it('previews appearance without saving until Save and discards changes on Cancel', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const onChange = vi.fn();
  const button = (name: string) => Array.from(container.querySelectorAll('button')).find((el) =>
    el.getAttribute('aria-label') === name || el.textContent === name)!;
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const board = () => container.querySelector('.letter-board-face')!;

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
    expect(palette.style.getPropertyValue('--palette-x')).toBe('0.88');
    palette.getBoundingClientRect = () => new DOMRect(176, 0, 200, 100);
    act(() => grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })));
    expect(palette.style.getPropertyValue('--palette-y')).toBe('24px');
    expect(palette.contains(button('Save'))).toBe(true);
    act(() => button('Style').click());
    expect(palette.querySelector('select[aria-label="Border finish"]')).not.toBeNull();
    expect(palette.style.getPropertyValue('--palette-x')).toBe('0.88');
    expect(container.querySelector<HTMLInputElement>('[aria-label="Font size"]')?.value).toBe('120');
    expect(container.querySelector<HTMLInputElement>('[aria-label="Border thickness"]')?.value).toBe('65');
    act(() => button('Text').click());
    const field = palette.querySelector('textarea')!;
    expect(palette.style.getPropertyValue('--palette-y')).toBe('24px');
    const measure = vi.spyOn(palette, 'getBoundingClientRect');
    grip.setPointerCapture = vi.fn();
    const drag = (type: string, clientX: number, clientY: number) => act(() => {
      grip.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX, clientY }), { isPrimary: true, pointerId: 1 }));
    });
    drag('pointerdown', 186, 10);
    drag('pointermove', 120, 50);
    drag('pointermove', 60, 80);
    expect(measure).toHaveBeenCalledTimes(1);
    expect(palette.style.getPropertyValue('--palette-x')).toBe('0.25');
    expect(palette.style.getPropertyValue('--palette-y')).toBe('70px');
    drag('lostpointercapture', 60, 80);
    drag('pointermove', 90, 120);
    expect(palette.style.getPropertyValue('--palette-y')).toBe('70px');
    expect(field.hidden).toBe(false);
    expect(field.rows).toBe(4);
    field.setSelectionRange(2, 6);
    act(() => button('Q').click());
    expect(field.value).toBe('A Q message');
    act(() => button('Backspace').click());
    expect(field.value).toBe('A  message');
    act(() => button('New line').click());
    expect(field.value).toBe('A \n message');
    act(() => button('Style').click());
    choose(container, 'Border finish', 'candy-cane');
    expect(board().getAttribute('data-board-finish')).toBe('candy-cane');
    choose(container, 'Border finish', 'black');
    expect(board().getAttribute('data-board-finish')).toBe('black');
    expect(onChange).not.toHaveBeenCalled();
    act(() => button('Cancel').click());
    expect(board().getAttribute('data-board-finish')).toBe('original');
    expect(button('Edit letter board').hidden).toBe(true);
    act(() => button('Show edit control').click());
    act(() => button('Edit letter board').click());
    act(() => button('Style').click());
    choose(container, 'Border finish', 'rustic');
    choose(container, 'Theme', 'christmas');
    choose(container, 'Christmas lights', 'warm-white-lights');
    expect(board().getAttribute('data-board-finish')).toBe('rustic');
    expect(board().querySelectorAll('.board-string')).toHaveLength(4);
    for (const lights of ['multicolor-leds', 'warm-white-leds']) {
      choose(container, 'Christmas lights', lights);
      expect(board().querySelector('.board-wire')?.getAttribute('data-led')).toBe('true');
    }
    choose(container, 'Theme', 'none');
    expect(board().querySelector('.board-wire')).toBeNull();
    expect(board().getAttribute('data-board-finish')).toBe('rustic');
    choose(container, 'Theme', 'christmas');
    choose(container, 'Christmas lights', 'christmas-lights');
    choose(container, 'Border finish', 'black');
    expect(board().querySelector('.board-wire')?.getAttribute('data-warm')).toBe('false');
    act(() => button('Save').click());
    expect(onChange).toHaveBeenCalledExactlyOnceWith({
      message: 'A long message', fontSize: 120, borderWidth: 65, borderFinish: 'black', theme: 'christmas', lights: 'christmas-lights',
    });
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
    expect(field.parentElement?.hidden).toBe(false);

    act(() => button('Q').click());
    expect(field.value).toBe('A\nCDBQ');
    expect(onChange).not.toHaveBeenCalled();
    act(() => button('Save').click());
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
    click('Style');
    choose(container, 'Board style', 'warm-gray');
    expect(container.querySelector('.letter-board-face')?.getAttribute('data-font-color')).toBe('black');
    click('White letters');
    click('Black letters');
    choose(container, 'Border finish', 'rustic');
    choose(container, 'Font', 'skinny');
    click('Saved');
    expect(container.textContent).toContain('No saved boards yet');
    click('Copy current');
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
    click('Create');
    expect(container.querySelector('.letter-board-preview strong')?.textContent).toBe('MY');
    click('Text');
    click('Backspace');
    click('Style');
    choose(container, 'Board style', 'felt');
    click('White letters');
    choose(container, 'Border finish', 'black');
    choose(container, 'Font', 'typewriter');
    click('Saved');
    expect(container.textContent).not.toContain('No saved boards yet');
    const preview = container.querySelector('.letter-board-thumbnail .letter-board-face')!;
    expect(preview.getAttribute('data-board-finish')).toBe('rustic');
    expect(preview.getAttribute('data-board-font')).toBe('skinny');
    expect(preview.getAttribute('data-board-style')).toBe('warm-gray');
    expect(preview.querySelector('.letter-board-line')?.textContent).toBe('Hi♫');
    click('Load MY');
    click('Replace');
    expect(container.querySelector('.letter-board-face')?.getAttribute('data-board-font')).toBe('skinny');
    expect(onChange).not.toHaveBeenCalled();
    click('Save');
    const board = { message: 'Hi♫', fontSize: 110, font: 'skinny', fontColor: 'black', style: 'warm-gray', borderFinish: 'rustic' };
    expect(onChange).toHaveBeenCalledExactlyOnceWith({
      ...board, presets: [{ id: expect.any(String), name: 'MY', board }],
    });
  } finally {
    cleanup();
  }
});

it('focuses the message and edits a saved board in place without changing the live board', () => {
  const { container, root, onChange, click, cleanup } = mountEditor();
  const preset = { id: '0123456789abcdef', name: 'Party', board: { message: 'HELLO\nALL' } };
  const settings = { message: 'Current', borderWidth: 75, presets: [preset] };
  try {
    act(() => root.render(<LetterBoard settings={settings} canEdit onChange={onChange} />));
    click('Show edit control');
    click('Edit letter board');
    expect(document.activeElement).toBe(container.querySelector('textarea'));
    click('Saved');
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
    click('Style');
    choose(container, 'Board style', 'tan');
    click('Update');
    expect(container.querySelector('.letter-board-preview span')?.textContent).toBe('HELLO\nALL!');
    expect(container.querySelector('textarea')?.value).toBe('Current');
    expect(onChange).not.toHaveBeenCalled();
    click('Save');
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
    click('Saved');
    click('Copy current');
    const name = container.querySelector<HTMLInputElement>('input[maxlength]')!;
    expect(name.value).toBe('Current');
    click('A');
    click('Style');
    click('Text');
    click('B');
    expect(name.value).toBe('AB');
    expect(container.querySelector('textarea')?.value).toBe('Current');
    click('Create');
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
    click('Save');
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
    click('B');
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Line 1');
    click('Select all');
    click('C');
    expect(container.querySelector('textarea')?.value).toBe('C');
    act(() => root.render(<LetterBoard settings={{ message: 'From another screen' }} revision={9} canEdit onChange={onChange} />));
    expect(container.textContent).toContain('Another screen changed the board');
    click('Save');
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ message: 'C' }, 8);
  } finally {
    cleanup();
  }
});

it('starts blank with a visible touch keyboard and suggests a name without changing the current board', () => {
  const { container, root, onChange, click, cleanup } = mountEditor();
  const settings = { message: 'Current', fontSize: 110 };
  try {
    act(() => root.render(<LetterBoard settings={settings} canEdit onChange={onChange} />));
    click('Show edit control');
    click('Edit letter board');
    const mode = () => container.querySelector('.letter-board-mode')?.textContent;
    expect(mode()).toBe('Editing current board');
    click('Saved');
    click('New board');
    expect(mode()).toBe('New board');
    const field = container.querySelector('textarea')!;
    expect(field.value).toBe('');
    expect(document.activeElement).toBe(field);
    expect(container.querySelector('.letter-board-keyboard')?.closest('[hidden]')).toBeNull();
    click('H');
    click('I');
    expect(container.querySelector<HTMLInputElement>('input[maxlength]')?.value).toBe('HI');
    click('Create');
    expect(field.value).toBe('Current');
    click('Edit HI');
    click('Style');
    expect(mode()).toBe('Editing saved board “HI”');
    click('Cancel');
    click('Save');
    expect(onChange).toHaveBeenCalledExactlyOnceWith({
      ...settings, presets: [{ id: expect.any(String), name: 'HI', board: { message: 'HI' } }],
    });
  } finally {
    cleanup();
  }
});

it.each(['new-year', 'valentines'])('saves a fifth line with the %s frame', (theme) => {
  const { container, root, onChange, click, cleanup } = mountEditor();
  try {
    const message = 'A\nB\nC\nD';
    act(() => root.render(<LetterBoard settings={{ message }} canEdit onChange={onChange} />));
    click('Show edit control');
    click('Edit letter board');
    click('New line');
    click('E');
    expect(container.querySelectorAll('.letter-board-line')).toHaveLength(5);
    click('Style');
    choose(container, 'Theme', theme);
    expect(container.querySelector('[data-board-theme="' + theme + '"] .board-garland')).toBeTruthy();
    expect(container.querySelectorAll('.garland-string')).toHaveLength(2);
    expect(container.querySelectorAll('.garland-charm')).toHaveLength(9);
    expect(container.querySelectorAll('.board-flecks')).toHaveLength(theme === 'valentines' ? 4 : 0);
    click('Save');
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ message: message + '\nE', theme });
  } finally {
    cleanup();
  }
});
