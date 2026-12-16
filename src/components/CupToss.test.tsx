// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WallPageActivity } from '../lib/wallPageActivity';
import { CupToss } from './CupToss';

let root: Root;
let container: HTMLDivElement;

function renderCupToss(active: boolean) {
  act(() => root.render(<WallPageActivity value={active}><CupToss /></WallPageActivity>));
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

function touch(target: Element, type: string, x: number, y: number, time: number) {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
  Object.defineProperties(event, {
    pointerId: { value: 1 },
    isPrimary: { value: true },
    pointerType: { value: 'touch' },
    timeStamp: { value: time },
  });
  act(() => { target.dispatchEvent(event); });
}

describe('Cup Toss', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    renderCupToss(true);
    const board = container.querySelector<HTMLElement>('.cup-board')!;
    vi.spyOn(board, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 800));
    board.querySelector<HTMLButtonElement>('.cup-launch')!.setPointerCapture = vi.fn();
  });
  afterEach(() => { vi.useRealTimers(); });

  it('uses release position even after a long hold and keeps separate racks', () => {
    const ball = container.querySelector('.cup-launch')!;
    const game = container.querySelector('.cup-toss')!;
    for (const delay of [3000, 10, 100]) {
      touch(ball, 'pointerdown', 300, 530, 0);
      touch(ball, 'pointermove', 320, 610, 5);
      act(() => { vi.advanceTimersByTime(delay); });
      touch(ball, 'pointerup', 300, 610, delay);
      act(() => { vi.advanceTimersByTime(800); });
    }
    expect(game.textContent).toContain('X 1/10');
    expect(game.textContent).toContain('O 1/10');
    expect(game.textContent).toContain('X missed');
    expect(game.getAttribute('data-turn')).toBe('O');
  });

  it('cancels a return to center, interrupted touch or app switch without throwing', () => {
    const ball = container.querySelector('.cup-launch')!;
    for (const end of ['pointerup', 'pointercancel', 'switch']) {
      touch(ball, 'pointerdown', 300, 530, 0);
      touch(ball, 'pointermove', 300, 610, 20);
      if (end === 'switch') {
        renderCupToss(false);
        renderCupToss(true);
      } else touch(ball, end, 300, 530, 40);
      touch(ball, 'pointerup', 300, 610, 50);
      act(() => { vi.advanceTimersByTime(800); });
      expect(container.querySelector('.cup-toss')!.getAttribute('data-turn')).toBe('X');
    }
  });
});
