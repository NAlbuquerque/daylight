import { expect, it } from 'vitest';
import { computerColumn, drop, emptyBoard, type Mark } from './fourInARow';

it.each([
  { stacks: ['X', 'X', '', 'X', 'X', '', ''], column: 2, cells: [0, 1, 2, 3, 4] },
  { stacks: ['', '', '', '', '', '', 'XXX'], column: 6, cells: [6, 13, 20, 27] },
  { stacks: ['X', 'OX', 'OOX', 'OXO', '', '', ''], column: 3, cells: [0, 8, 16, 24] },
  { stacks: ['', '', '', 'OXO', 'OOX', 'OX', 'X'], column: 3, cells: [24, 18, 12, 6] },
])('marks the whole winning line in $stacks', ({ stacks, column, cells }) => {
  const board = stacks.map((stack) => [...stack] as Mark[]);
  expect(drop(board, column, 'X')?.winning).toEqual([cells]);
});

it('handles a draw, rejects full columns and preserves the prior board', () => {
  const board = [...'XXOOXXO'].map((bottom) => [...(bottom === 'X' ? 'XOXOXO' : 'OXOXOX')] as Mark[]);
  board[0].pop();
  const result = drop(board, 0, 'O')!;
  expect(result.full).toBe(true);
  expect(result.winning.length).toBe(0);
  expect(drop(result.board, 0, 'X')).toBeNull();
  expect(board[0]).toHaveLength(5);
});

it('blocks an immediate threat unless the computer can win first', () => {
  const board = emptyBoard.map((stack) => [...stack]);
  board[0] = ['X', 'X', 'X'];
  expect(computerColumn(board)).toBe(0);
  board[6] = ['O', 'O', 'O'];
  expect(computerColumn(board)).toBe(6);
});
