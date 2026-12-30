import { expect, it } from 'vitest';
import { boardLineLength, defaultBoardMessage, isBoardMessage, isBoardSettings } from './message';

it('accepts a multiline message, empty board, and touch-tray symbols', () => {
  expect(isBoardMessage('HELLO\n'.repeat(12))).toBe(true);
  expect(isBoardMessage(defaultBoardMessage)).toBe(true);
  expect(isBoardMessage('')).toBe(true);
  expect(isBoardMessage('HELLO\n♥ ★')).toBe(true);
});

it('rejects overflow and control characters', () => {
  expect(isBoardMessage('X'.repeat(boardLineLength + 1))).toBe(false);
  expect(isBoardMessage('A\n'.repeat(257))).toBe(false);
  expect(isBoardMessage('A\tB')).toBe(false);
});

it('validates complete, distinct presets without nested libraries', () => {
  const preset = { id: '0123456789abcdef', name: 'Rustic', board: { message: '☺ ♪ →', style: 'tan', borderFinish: 'rustic', borderWidth: 200 } };
  const board = { message: 'Current', presets: [preset] };
  expect(isBoardSettings(board)).toBe(true);
  expect(isBoardSettings({ ...board, presets: [preset, preset] })).toBe(false);
  expect(isBoardSettings({ ...board, presets: [{ ...preset, board }] })).toBe(false);
  expect(isBoardSettings({ ...board, presets: [{ ...preset, board: { message: '', fontSize: 500 } }] })).toBe(false);
});
