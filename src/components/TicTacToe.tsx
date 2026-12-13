import { Circle, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../ui/Controls';
import './tic-tac-toe.css';

const lines = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];
const empty = Array<'X' | 'O' | null>(9).fill(null);

export function TicTacToe() {
  const [board, setBoard] = useState(empty);
  const line = lines.find(([a, b, c]) => board[a] && board[a] === board[b] && board[b] === board[c]);
  const finished = !!line || board.every(Boolean);
  const turn = board.filter(Boolean).length % 2 ? 'O' : 'X';

  return (
    <section className="tic-tac-toe" aria-labelledby="game-title">
      <h1 id="game-title">Tic Tac Toe</h1>
      <p role="status">{line ? `${board[line[0]]} wins!` : finished ? 'Draw!' : `${turn}’s turn`}</p>
      <div className="tic-board">
        {board.map((mark, index) => (
          <Button key={index} data-mark={mark} data-winning={line?.includes(index)}
            aria-label={`Row ${Math.floor(index / 3) + 1}, column ${index % 3 + 1}, ${mark ?? 'empty'}`}
            aria-disabled={finished || !!mark}
            onClick={() => {
              if (!finished && !mark) setBoard(board.map((cell, i) => i === index ? turn : cell));
            }}>
            {mark === 'X' && <X aria-hidden="true" />}
            {mark === 'O' && <Circle aria-hidden="true" />}
          </Button>
        ))}
      </div>
      <Button variant={finished ? 'primary' : 'soft'} onClick={() => setBoard(empty)}>
        <RotateCcw size={20} aria-hidden="true" /> {finished ? 'Play again' : 'Restart'}
      </Button>
    </section>
  );
}
