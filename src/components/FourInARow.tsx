import { Bot, ChevronDown, Circle, X } from 'lucide-react';
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { columns, computerColumn, drop, emptyBoard, rows, type Mark } from '../domain/fourInARow';
import { useWallPageActive } from '../lib/wallPageActivity';
import { Button } from '../ui/Controls';
import { GameFrame } from './GameFrame';
import { useGameEffects } from './useGameEffects';
import './four-in-a-row.css';

const start = { board: emptyBoard, turn: 'X' as Mark, winning: [] as number[][], full: false };
const levels = Array.from({ length: rows }, (_, index) => rows - index - 1);

function WinningOutline({ line }: { line: number[] }) {
  // One SVG unit per slot. Board rows count up from the bottom.
  const first = line[0];
  const last = line[line.length - 1];
  const x = first % columns + 0.5;
  const y = rows - Math.floor(first / columns) - 0.5;
  const dx = last % columns - first % columns;
  const dy = Math.floor(first / columns) - Math.floor(last / columns);
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  return (
    <rect transform={`translate(${x} ${y}) rotate(${angle})`}
      x={-0.5} y={-0.5} width={Math.hypot(dx, dy) + 1} height={1} rx={0.5} />
  );
}

export function FourInARow({ onHelp }: { onHelp: () => void }) {
  const active = useWallPageActive();
  const effects = useGameEffects(active);
  const { sound, setCelebrating } = effects;
  const [game, setGame] = useState(start);
  const [scores, setScores] = useState({ X: 0, O: 0 });
  const [solo, setSolo] = useState(false);
  const { board, turn, winning, full } = game;
  const winner = winning.length ? turn : undefined;
  const finished = !!winner || full;
  const thinking = solo && turn === 'O' && !finished;
  const readyAt = useRef(0);

  const play = useCallback((column: number) => {
    if (!active || finished) return;
    const next = drop(board, column, turn);
    if (!next) return;
    readyAt.current = performance.now() + 550;
    const won = next.winning.length > 0;
    setGame({ ...next, turn: won ? turn : turn === 'X' ? 'O' : 'X' });
    sound(turn);
    if (won) {
      setScores((current) => ({ ...current, [turn]: current[turn] + 1 }));
      setCelebrating(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }
  }, [active, board, finished, setCelebrating, sound, turn]);

  useEffect(() => {
    if (!active || !thinking) return;
    const timer = window.setTimeout(() => play(computerColumn(board)), 850);
    return () => window.clearTimeout(timer);
  }, [active, board, play, thinking]);

  function restart() {
    setGame(start);
    setCelebrating(false);
    readyAt.current = 0;
  }

  return (
    <GameFrame onHelp={onHelp} title="Four in a Row" className="four-in-a-row" turn={turn} winner={winner} finished={finished}
      effects={effects} scores={scores} resetScores={() => setScores({ X: 0, O: 0 })} restart={restart}
      action={(
        <Button aria-pressed={solo} onClick={() => setSolo(!solo)}>
          <Bot size={20} aria-hidden="true" /> Solo
        </Button>
      )}>
      <div className="tic-clock">{finished ? 'Round over' : thinking ? 'Computer is choosing…' : solo ? 'You’re X · Tap a column' : 'Tap a column'}</div>
      <div className="four-board" role="group" aria-label="Four in a Row board">
        {board.map((stack, column) => {
          const blocked = finished || thinking || stack.length === rows;
          const contents = stack.length ? 'bottom to top ' + stack.join(', ') : 'empty';
          return (
            <Button key={column} aria-disabled={blocked}
              aria-label={`Column ${column + 1}, ${stack.length === rows ? 'full, ' : ''}${contents}`}
              onKeyDown={(event) => { if (event.repeat) event.preventDefault(); }}
              onClick={(event) => {
                // Ignore taps queued during the previous drop, even if dispatch was delayed.
                if (!blocked && event.timeStamp >= readyAt.current && performance.now() >= readyAt.current) play(column);
              }}>
              <ChevronDown aria-hidden="true" />
              {levels.map((row) => {
                const mark = stack[row];
                const SymbolIcon = mark === 'X' ? X : Circle;
                return (
                  <span key={row} className="four-slot">
                    {mark && <span className="four-disc" data-mark={mark}
                      style={{ '--fall': `${(row - rows) * 115}%` } as CSSProperties}>
                      <SymbolIcon aria-hidden="true" />
                    </span>}
                  </span>
                );
              })}
            </Button>
          );
        })}
        {winner && (
          <svg className="four-outline" viewBox={`0 0 ${columns} ${rows}`} aria-hidden="true">
            {winning.map((line) => <WinningOutline key={line.join('-')} line={line} />)}
          </svg>
        )}
      </div>
    </GameFrame>
  );
}
