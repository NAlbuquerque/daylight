export type Mark = 'X' | 'O';
export const rows = 6;
export const columns = 7;

// Each column is a stack, starting at the bottom of the board.
export const emptyBoard = Array.from({ length: columns }, (): Mark[] => []);
type Board = typeof emptyBoard;

export function drop(board: Board, column: number, mark: Mark) {
  if (!board[column] || board[column].length >= rows) return null;
  const next = board.map((stack, index) => index === column ? [...stack, mark] : stack);
  const row = board[column].length;
  const winning: number[][] = [];
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const line = [row * columns + column];
    for (const sign of [-1, 1]) {
      let x = column + sign * dx;
      let y = row + sign * dy;
      while (next[x]?.[y] === mark) {
        const cell = y * columns + x;
        if (sign < 0) line.unshift(cell);
        else line.push(cell);
        x += sign * dx;
        y += sign * dy;
      }
    }
    if (line.length >= 4) winning.push(line);
  }
  return { board: next, winning, full: next.every((stack) => stack.length === rows) };
}

export function computerColumn(board: Board) {
  const open = [3, 2, 4, 1, 5, 0, 6].filter((x) => board[x].length < rows);
  const wins = (position: Board, player: Mark) => open.find((x) => drop(position, x, player)?.winning.length);
  // Take a win, block a threat, then favor the center without setting up a win above us.
  return wins(board, 'O') ?? wins(board, 'X')
    ?? open.find((x) => wins(drop(board, x, 'O')!.board, 'X') === undefined)
    ?? open[0];
}
