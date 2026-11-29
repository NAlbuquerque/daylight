import { expect, it } from 'vitest';
import { boardLineLength, defaultBoardMessage, isBoardMessage } from './message';

it('accepts a multiline message, empty board, and touch-tray symbols', () => {
  expect(isBoardMessage(defaultBoardMessage)).toBe(true);
  expect(isBoardMessage('')).toBe(true);
  expect(isBoardMessage('HELLO\n♥ ★')).toBe(true);
});

it('rejects overflow and control characters', () => {
  expect(isBoardMessage('X'.repeat(boardLineLength + 1))).toBe(false);
  expect(isBoardMessage('A\nB\nC\nD\nE')).toBe(false);
  expect(isBoardMessage('A\tB')).toBe(false);
});
