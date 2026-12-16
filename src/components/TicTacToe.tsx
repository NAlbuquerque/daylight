import { Circle, RotateCcw, Timer, Volume2, VolumeX, X } from 'lucide-react';
import { type CSSProperties, useCallback, useEffect, useId, useRef, useState } from 'react';
import { Button } from '../ui/Controls';
import { useWallPageActive } from '../lib/wallPageActivity';
import { celebrate, playMark } from './ticTacToeEffects';
import { useTurnClock } from './useTurnClock';
import './tic-tac-toe.css';

const lines = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];
const empty = Array<'X' | 'O' | null>(9).fill(null);

function winningLine(board: typeof empty) {
  return lines.find(([a, b, c]) => board[a] && board[a] === board[b] && board[b] === board[c]);
}

function TurnGlow({ mark }: { mark: 'X' | 'O' }) {
  const id = useId();
  return (
    <svg className={`tic-peek tic-${mark.toLowerCase()}`} viewBox="0 0 100 160" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-glow`} x2="80%">
          <stop stopColor="currentColor" stopOpacity=".16" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
        <mask id={id}>
          <rect width="100" height="160" fill="white" />
          {mark === 'X'
            ? <path d="M-10 60 30 100 M-10 100 30 60" transform="rotate(8 10 80)" stroke="black" strokeWidth="11" strokeLinecap="round" />
            : <circle cx="7" cy="80" r="23" fill="none" stroke="black" strokeWidth="9" />}
        </mask>
      </defs>
      <rect width="100" height="160" fill={`url(#${id}-glow)`} mask={`url(#${id})`} />
    </svg>
  );
}

export function TicTacToe() {
  const active = useWallPageActive();
  const audio = useRef<AudioContext | null>(null);
  const [muted, setMuted] = useState(false);
  const SoundIcon = muted ? VolumeX : Volume2;
  const soundLabel = muted ? 'Unmute sounds' : 'Mute sounds';
  const confetti = useRef<HTMLCanvasElement>(null);
  const [celebrating, setCelebrating] = useState(false);
  const [board, setBoard] = useState(empty);
  const [scores, setScores] = useState({ X: 0, O: 0 });
  const [draws, setDraws] = useState(0);
  const [limit, setLimit] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const turn = board.filter(Boolean).length % 2 ? 'O' : 'X';
  const opponent = turn === 'X' ? 'O' : 'X';
  const line = winningLine(board);
  const winner = timedOut ? opponent : line && board[line[0]];
  const finished = !!winner || board.every(Boolean);

  const win = useCallback((timeout: boolean) => {
    const player = timeout ? opponent : turn;
    setScores((current) => ({ ...current, [player]: current[player] + 1 }));
    setTimedOut(timeout);
    setDraws(0);
    setLimit(0);
    setCelebrating(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, [opponent, turn]);
  const onTimeout = useCallback(() => win(true), [win]);
  const clock = useTurnClock(board, finished ? 0 : limit, onTimeout);
  const highlight = finished ? winner : turn;
  const shaking = active && !finished && limit > 0 && clock.remaining <= 10;

  function toggleQuickTurn() {
    setLimit(limit ? 0 : 15);
    setDraws(0);
  }

  function restart() {
    setBoard([...empty]);
    setTimedOut(false);
    setCelebrating(false);
  }

  useEffect(() => {
    if (!active || muted) return;
    return () => {
      void audio.current?.close();
      audio.current = null;
    };
  }, [active, muted]);

  useEffect(() => {
    if (!celebrating) return;
    if (!active || !confetti.current) {
      setCelebrating(false);
      return;
    }
    const cancel = celebrate(confetti.current);
    const timeout = window.setTimeout(() => setCelebrating(false), 4200);
    return () => {
      window.clearTimeout(timeout);
      cancel?.();
    };
  }, [active, celebrating]);

  function play(index: number) {
    if (!active || finished || board[index]) return;
    if (clock.expired()) return onTimeout();
    const next: typeof empty = board.map((cell, i) => i === index ? turn : cell);
    setBoard(next);
    if (winningLine(next)) win(false);
    else if (next.every(Boolean)) {
      if (limit) setLimit(Math.max(5, limit - 5));
      else if (draws === 2) setLimit(15);
      else setDraws(draws + 1);
    }
    if (muted || !window.AudioContext) return;
    try {
      audio.current ??= new AudioContext();
      playMark(audio.current, turn);
    } catch { /* The game still works without audio output. */ }
  }

  return (
    <section className="tic-tac-toe" aria-labelledby="game-title" data-turn={finished ? undefined : turn} data-winner={winner}>
      {celebrating && <canvas ref={confetti} aria-hidden="true" />}
      <div className="tic-heading">
        <TurnGlow mark="X" />
        <TurnGlow mark="O" />
        <h1 id="game-title">Tic Tac Toe</h1>
        <p role="status" aria-atomic="true" data-celebrating={celebrating}>
          {winner ? Array.from(`${winner} wins!`, (letter, i) => (
            <span key={i} style={{ animationDelay: `${i * 65}ms` }}>{letter}</span>
          )) : finished ? 'Draw!' : `${turn}’s turn`}
        </p>
      </div>
      <div className="tic-scores" role="group" aria-label="Wins">
        <span data-highlight={highlight === 'X'}>X <strong>{scores.X}</strong></span>
        <Button variant="quiet" onClick={() => setScores({ X: 0, O: 0 })}>Reset scores</Button>
        <span data-highlight={highlight === 'O'}>O <strong>{scores.O}</strong></span>
      </div>
      <div className="tic-clock">
        {timedOut && !limit && <span role="status">{turn} ran out of time</span>}
        {limit > 0 && (finished ? <span role="status">Next round · {limit}s per turn</span> : (
          <>
            <div className="tic-track" role="progressbar" aria-label="Turn time remaining"
              aria-valuemin={0} aria-valuenow={clock.remaining} aria-valuemax={limit} aria-valuetext={`${clock.remaining}s`}>
              <span ref={clock.fill} style={{ transform: `scaleX(${clock.remaining / limit})` }} />
            </div>
            <span>{clock.remaining}s</span>
          </>
        ))}
      </div>
      <div className="tic-board" data-shaking={shaking}
        style={shaking ? { '--shake': (11 - clock.remaining) / 10 } as CSSProperties : undefined}>
        {board.map((mark, index) => (
          <Button key={index} data-mark={mark} data-winning={line?.includes(index)}
            style={{ animationDelay: `-${index * 97}ms` }}
            aria-label={`Row ${Math.floor(index / 3) + 1}, column ${index % 3 + 1}, ${mark ?? 'empty'}`}
            aria-disabled={finished || !!mark}
            onClick={() => play(index)}>
            {mark === 'X' && <X aria-hidden="true" />}
            {mark === 'O' && <Circle aria-hidden="true" />}
          </Button>
        ))}
      </div>
      <div className="tic-actions">
        <Button variant={finished ? 'primary' : 'soft'} onClick={restart}>
          <RotateCcw size={20} aria-hidden="true" /> {finished ? 'Play again' : 'Restart'}
        </Button>
        <Button aria-pressed={limit > 0} onClick={toggleQuickTurn}>
          <Timer size={20} aria-hidden="true" /> Quick Turn
        </Button>
        <Button className="tic-sound" aria-label={soundLabel} title={soundLabel} onClick={() => setMuted(!muted)}>
          <SoundIcon size={20} aria-hidden="true" /> <span>{soundLabel}</span>
        </Button>
      </div>
    </section>
  );
}
