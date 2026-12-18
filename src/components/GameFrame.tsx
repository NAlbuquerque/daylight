import { CircleHelp, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { Button } from '../ui/Controls';
import type { useGameEffects } from './useGameEffects';
import './tic-tac-toe.css';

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

type Mark = 'X' | 'O';

export function GameFrame({ title, className, turn, winner, finished, effects, scores, resetScores, goal, turnLabel, onHelp, restart, action, children }: {
  title: string;
  className: string;
  turn: Mark;
  winner?: Mark | null;
  finished: boolean;
  effects: ReturnType<typeof useGameEffects>;
  scores: Record<Mark, number>;
  resetScores?: () => void;
  goal?: number;
  turnLabel?: string;
  onHelp?: () => void;
  restart: () => void;
  action: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  const { celebrating, confetti } = effects;
  const highlight = finished ? winner : turn;

  return (
    <section className={`game-frame ${className}`} aria-labelledby={titleId} data-turn={finished ? undefined : turn} data-winner={winner}>
      {celebrating && <canvas ref={confetti} aria-hidden="true" />}
      <div className="tic-heading">
        <TurnGlow mark="X" />
        <TurnGlow mark="O" />
        <h1 id={titleId}>{title}</h1>
        <p role="status" aria-atomic="true" data-celebrating={celebrating}>
          {winner ? Array.from(`${winner} wins!`, (letter, i) => (
            <span key={i} style={{ animationDelay: `${i * 65}ms` }}>{letter}</span>
          )) : finished ? 'Draw!' : turnLabel ?? `${turn}’s turn`}
        </p>
      </div>
      <div className="tic-scores" role="group" aria-label={goal ? 'Points' : 'Wins'}>
        <span data-highlight={highlight === 'X'}>X <strong>{scores.X}</strong></span>
        {goal ? <strong>First to {goal}</strong> : <Button variant="quiet" onClick={resetScores}>Reset scores</Button>}
        <span data-highlight={highlight === 'O'}>O <strong>{scores.O}</strong></span>
      </div>
      {children}
      <GameActions {...{ effects, finished, restart, action, onHelp }} />
    </section>
  );
}

export function GameActions({ effects, finished, restart, action, onHelp }: {
  effects: ReturnType<typeof useGameEffects>;
  finished: boolean;
  restart: () => void;
  action: ReactNode;
  onHelp?: () => void;
}) {
  const { muted, setMuted } = effects;
  const SoundIcon = muted ? VolumeX : Volume2;
  const soundLabel = muted ? 'Unmute sounds' : 'Mute sounds';
  return (
    <div className="tic-actions">
      <Button variant={finished ? 'primary' : 'soft'} onClick={restart}>
        <RotateCcw size={20} aria-hidden="true" /> {finished ? 'Play again' : 'Restart'}
      </Button>
      {action}
      {onHelp && <Button className="game-help" aria-label="Help" aria-haspopup="dialog" onClick={onHelp}>
        <CircleHelp size={20} aria-hidden="true" /> <span>Help</span>
      </Button>}
      <Button className="tic-sound" aria-label={soundLabel} title={soundLabel} onClick={() => setMuted(!muted)}>
        <SoundIcon size={20} aria-hidden="true" /> <span>{soundLabel}</span>
      </Button>
    </div>
  );
}
