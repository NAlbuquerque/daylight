export const whiteboardEndpoint = '/api/whiteboard';
export const boardLimit = 4 * 1024 * 1024;
export const inks = {
  Black: ['#232937', '#f5faff'], Blue: ['#1661d1', '#43deff'], Green: ['#007d56', '#42ff99'],
  Orange: ['#ce6200', '#ffbd38'], Red: ['#d62945', '#ff4265'], Purple: ['#8040c6', '#cd80ff'],
};
export type Ink = keyof typeof inks;
export type Point = { x: number; y: number };
export type Stroke = { ink: Ink | null; width: number; points: Point[] };
// null follows the wall theme until the user picks a board color.
export type Board = { width: number; height: number; neon: boolean | null; strokes: Stroke[] };
export type BoardSnapshot = { revision: number; board: Board | null };

export function isBoard(value: unknown): value is Board {
  const board = value as Board;
  const dimension = (n: number) => Number.isInteger(n) && n > 0 && n <= 8192;
  return !!board && dimension(board.width) && dimension(board.height) && (board.neon === null || typeof board.neon === 'boolean')
    && Array.isArray(board.strokes) && board.strokes.every(stroke =>
      stroke && (stroke.ink === null || (typeof stroke.ink === 'string' && Object.hasOwn(inks, stroke.ink)))
      && Number.isInteger(stroke.width) && stroke.width > 0 && stroke.width <= 120
      && Array.isArray(stroke.points) && stroke.points.length > 0
      && stroke.points.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)));
}
