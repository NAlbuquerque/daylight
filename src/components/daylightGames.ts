import { BicepsFlexed, Brain, createLucideIcon, Dices, Disc3, Grid3X3, Timer } from 'lucide-react';

const TicTacToeIcon = createLucideIcon('TicTacToe', [
  ['path', { d: 'M8 2v20M16 2v20M2 8h20M2 16h20', key: 'board', strokeWidth: 1.5 }],
  ['path', { d: 'M2 2l3 3M5 2 2 5M10.5 10.5l3 3M13.5 10.5l-3 3', key: 'crosses', strokeWidth: 1.5 }],
  ['circle', { cx: 20.5, cy: 3.5, r: 1.8, key: 'top-ring', strokeWidth: 1.5 }],
  ['circle', { cx: 3.5, cy: 20.5, r: 1.8, key: 'bottom-ring', strokeWidth: 1.5 }],
]);

export const daylightGames = [
  { id: 'tic-tac-toe', label: 'Tic Tac Toe', Icon: TicTacToeIcon },
  { id: 'four-in-a-row', label: 'Four in a Row', Icon: Grid3X3 },
  { id: 'shuffleboard', label: 'Shuffleboard', Icon: Disc3 },
  { id: 'plinko', label: 'Plinko', Icon: Dices },
  { id: 'boxing', label: 'Boxing', Icon: BicepsFlexed },
  { id: 'trivia', label: 'Trivia', Icon: Brain },
  { id: 'one-second', label: 'One Second', Icon: Timer },
] as const;

export type DaylightGame = (typeof daylightGames)[number]['id'];
