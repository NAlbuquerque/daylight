import { Circle, Crown, Diamond, Shield, Sparkles, Triangle, Wine, X } from 'lucide-react';
import { memo, useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import {
  clampAim, drop, flickVelocity, flickWindowMs, frameMs, heldPuck, pegRadius, pegs, pocketsForRound,
  radius, resolvePocket, rest, swingPuck, width, winningScores, type DragSample, type PlinkoMode, type Swing,
} from '../domain/plinko';
import { useWallPageActive } from '../lib/wallPageActivity';
import { Button, Select } from '../ui/Controls';
import { GameActions } from './GameFrame';
import { useGameEffects } from './useGameEffects';
import './plinko.css';

const players = [
  { name: 'Blue', Mark: X, color: 'var(--accent)', neon: '#259aff' },
  { name: 'Pink', Mark: Circle, color: 'var(--pink)', neon: '#ff509d' },
  { name: 'Mint', Mark: Triangle, color: 'light-dark(#007458, #79f5cd)', neon: '#24e8b3' },
  { name: 'Gold', Mark: Diamond, color: 'light-dark(#905800, #ffdb73)', neon: '#ffba28' },
];
const icons = { Cheers: Wine, Shield, Mystery: null, King: Crown, Joker: Sparkles };
const empty = players.map(() => ({ points: 0, shield: false }));
type Aim = { grip: number; swing: Swing };
const center: Aim = { grip: width / 2, swing: rest };
type Drag = Aim & {
  id: number;
  samples: DragSample[];
  last: number;
  frame?: number;
  reduced: boolean;
};
type Flight = ReturnType<typeof drop>;

const Pegs = memo(function Pegs() {
  const id = useId();
  return <>
    <defs>
      <radialGradient id={id} cx=".42" cy=".2" r=".83">
        <stop stopColor="white" /><stop offset=".36" stopColor="#9ab9d5" />
        <stop offset=".83" stopColor="#3c516b" /><stop offset="1" stopColor="#b1e1ff" />
      </radialGradient>
    </defs>
    {pegs.map(({ x, y }, i) => <g key={i}>
      <circle cx={x} cy={y + 4} r={pegRadius + 1} fill="#0009" />
      <circle cx={x} cy={y} r={pegRadius} fill={`url(#${id})`} />
    </g>)}
  </>;
});

function Puck({ turn, aim, flight, active, onLand, sound }: {
  turn: number; aim: Aim; flight: Flight | null; active: boolean;
  onLand: () => void; sound: () => void;
}) {
  const [index, setIndex] = useState(0);
  const elapsed = useRef(0);
  const { Mark } = players[turn];
  useEffect(() => {
    if (!flight || !active) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onLand();
      return;
    }
    let last = performance.now();
    let handle: number;
    let lastSound = 0;
    const { frames } = flight;
    function tick(now: number) {
      const from = Math.floor(elapsed.current / frameMs);
      elapsed.current += Math.max(0, now - last);
      last = now;
      const next = Math.floor(elapsed.current / frameMs);
      if (next >= frames.length) {
        onLand();
        return;
      }
      if (now - lastSound > 100 && frames.slice(from, next).some(frame => frame.hit >= 0)) {
        sound();
        lastSound = now;
      }
      setIndex(next);
      handle = requestAnimationFrame(tick);
    }
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [active, flight, onLand, sound]);

  const { x, y, angle } = flight?.frames[index] ?? heldPuck(aim.grip, aim.swing);
  const trail = flight?.frames.slice(Math.max(0, index - 52), index + 1) ?? [];
  // Fade by age so the tail stays dim even when a bounce reverses direction.
  const points = trail.map(f => `${f.x},${f.y}`);
  return <>
    {points.map((_, i) => {
      if (i % 2 || i === points.length - 1) return null;
      const segment = points.slice(i, i + 3).join(' ');
      return <g key={i} strokeOpacity={((i + 1) / (points.length - 1)) ** 2}>
        <polyline className="plinko-trail plinko-halo" points={segment} />
        <polyline className="plinko-trail" points={segment} />
      </g>;
    })}
    {trail.map(({ hit }, i) => hit < 0 ? null : <circle key={index - trail.length + i} className="plinko-hit"
      cx={pegs[hit].x} cy={pegs[hit].y} r={pegRadius} opacity={(i + 1) / trail.length} />)}
    <g className="plinko-chip" transform={`translate(${x} ${y}) rotate(${angle * 180 / Math.PI})`}>
      <circle r={radius + 6} fill="var(--neon)" opacity=".22" />
      <circle r={radius} fill="var(--neon)" stroke="white" strokeWidth="2" />
      <circle r="20" fill="#00134155" stroke="white" strokeWidth="2" strokeDasharray="10 22" />
      <Mark x="-14" y="-14" size={28} color="white" strokeWidth="4" />
    </g>
  </>;
}

export function Plinko({ onHelp }: { onHelp: () => void }) {
  const active = useWallPageActive();
  const effects = useGameEffects(active);
  const [count, setCount] = useState(2);
  const [goal, setGoal] = useState<number>(winningScores[0]);
  const [scores, setScores] = useState(empty);
  const [mode, setMode] = useState<PlinkoMode>('Party');
  const [completed, setCompleted] = useState(0);
  const turn = completed % count;
  const round = Math.floor(completed / count) + 1;
  const pockets = pocketsForRound(mode, round);
  const [aim, setAim] = useState<Aim>(center);
  const [flight, setFlight] = useState<Flight | null>(null);
  const [result, setResult] = useState<ReturnType<typeof resolvePocket> | null>(null);
  const drag = useRef<Drag | null>(null);
  const launch = useRef<HTMLButtonElement>(null);
  const { Mark, name, color, neon } = players[turn];
  const winner = scores[turn].points >= goal;
  const ready = active && !flight;
  const title = useId();

  function stopDrag() {
    if (drag.current?.frame !== undefined) cancelAnimationFrame(drag.current.frame);
    drag.current = null;
  }

  function cancel() {
    stopDrag();
    setAim(center);
  }
  useEffect(() => {
    if (!active) cancel();
    return stopDrag;
  }, [active]);

  const focusOnReset = useRef(false);
  useEffect(() => {
    if (ready && focusOnReset.current) {
      launch.current?.focus({ preventScroll: true });
      focusOnReset.current = false;
    }
  }, [ready]);

  function reset(restart: boolean) {
    focusOnReset.current = !ready;
    cancel();
    setCompleted(restart ? 0 : completed + 1);
    if (restart) setScores(empty);
    setFlight(null);
    setResult(null);
    effects.setCelebrating(false);
  }

  function sample(event: PointerEvent<HTMLButtonElement>): DragSample {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: clampAim((event.clientX - rect.left) / rect.width * width), time: event.timeStamp };
  }

  function advance(gesture: Drag, grip: number) {
    const now = performance.now();
    if (!gesture.reduced) {
      gesture.swing = swingPuck(gesture.swing, grip - gesture.grip, now - gesture.last);
    }
    gesture.grip = grip;
    gesture.last = now;
    return { grip, swing: gesture.swing };
  }

  function settle(gesture: Drag) {
    if (gesture.frame !== undefined || gesture.swing === rest) return;
    gesture.frame = requestAnimationFrame(() => {
      gesture.frame = undefined;
      setAim(advance(gesture, gesture.grip));
      settle(gesture);
    });
  }

  function move(event: PointerEvent<HTMLButtonElement>, release = false) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const point = sample(event);
    const next = advance(gesture, point.x);
    if (release) {
      play(next, flickVelocity(gesture.samples, point));
      return;
    }
    gesture.samples = gesture.samples.filter(previous => point.time - previous.time <= flickWindowMs);
    gesture.samples.push(point);
    setAim(next);
    settle(gesture);
  }

  function play(start: Aim, velocity = 0) {
    if (!ready) return;
    stopDrag();
    effects.sound('O');
    // Vary the bounce slightly without steering a straight release sideways.
    setFlight(drop(start.grip, velocity, start.swing, 0.47 + Math.random() * 0.02));
  }
  function land() {
    if (!flight) return;
    const outcome = resolvePocket(scores[turn], pockets[flight.slot], Math.random());
    setScores(scores.map((score, i) => i === turn ? outcome : score));
    setResult(outcome);
    effects.sound('X');
    if (outcome.points >= goal) effects.setCelebrating(true);
  }

  return (
    <section className="game-frame plinko" aria-labelledby={title} data-turn={winner ? undefined : name}
      data-winner={winner ? name : undefined} style={{ '--player-color': color, '--neon': neon } as CSSProperties}>
      {effects.celebrating && <canvas ref={effects.confetti} aria-hidden="true" />}
      <div className="tic-heading">
        <Mark className="plinko-glow" data-side={turn === count - 1 ? 'right' : 'left'} aria-hidden="true" />
        <h1 id={title}>Plinko</h1>
        <p role="status">{winner ? `${name} wins!` : `${name}’s turn`}</p>
      </div>
      <div className="tic-scores" role="group" aria-label="Points">
        {players.slice(0, count).map(({ Mark, name, color }, i) =>
          <span key={name} style={{ '--team': color } as CSSProperties} data-highlight={i === turn}>
            <Mark aria-label={name} size="1em" strokeWidth={3} />
            <strong>{scores[i].points}</strong>
            {scores[i].shield && <Shield size=".55em" aria-label="Shield" />}
          </span>)}
      </div>
      {!completed && !flight ? (
        <div className="plinko-setup">
          <div className="plinko-modes" role="group" aria-label="Game mode">
            {(['Party', 'Points'] as const).map(option =>
              <Button key={option} aria-pressed={mode === option} variant={mode === option ? 'primary' : 'quiet'}
                onClick={() => setMode(option)}>{option}</Button>)}
          </div>
          <Select aria-label="Winning score" value={goal} onChange={event => setGoal(Number(event.target.value))}>
            {winningScores.map(score => <option key={score} value={score}>First to {score}</option>)}
          </Select>
        </div>
      ) : (
        <div className="plinko-round" role="status">
          {mode} · Round {round} · {round < 4 ? 'Joker in round 4' : 'Joker active'}
        </div>
      )}
      <div className="plinko-stage">
        <div className="plinko-board" data-result={!!result}>
          <svg viewBox="0 0 700 1050" aria-hidden="true">
            <Pegs />
            {!result && <Puck key={flight ? 'flight' : 'ready'} turn={turn} aim={aim} flight={flight} active={active}
              onLand={land} sound={() => effects.sound('X')} />}
          </svg>
          <Button ref={launch} className="plinko-launch" data-wall-swipe="local" aria-label={`Aim and drop ${name} puck`} aria-disabled={!ready}
            tabIndex={ready ? 0 : -1}
            onPointerDown={event => {
              if (!ready || event.button !== 0 || drag.current !== null) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              const point = sample(event);
              drag.current = {
                id: event.pointerId, grip: point.x, swing: rest, samples: [point], last: performance.now(),
                reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
              };
              setAim({ grip: point.x, swing: rest });
            }}
            onPointerMove={event => move(event)}
            onPointerUp={event => move(event, true)}
            onLostPointerCapture={event => { if (drag.current?.id === event.pointerId) cancel(); }}
            onPointerCancel={event => { if (drag.current?.id === event.pointerId) cancel(); }}
            onClick={event => { if (!event.detail) play(aim); }}
            onKeyDown={event => {
              if (!ready) return;
              if (event.key === 'Escape') cancel();
              if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault();
                const grip = clampAim(aim.grip + (event.key === 'ArrowLeft' ? -20 : 20));
                setAim({ grip, swing: rest });
              }
            }} />
          {ready && aim === center && <div className="plinko-hint">Drag to aim · Release to drop</div>}
          <div className="plinko-slots">
            {pockets.map((label, i) => {
              const Icon = typeof label === 'number' ? null : icons[label];
              return <div key={i} data-pocket={label} data-lit={!!result && flight?.slot === i}>
                {typeof label === 'number' ? <strong>+{label}</strong> :
                  <>{Icon ? <Icon /> : <b>?</b>}<span>{label}</span></>}
              </div>;
            })}
          </div>
          {result && <div className="plinko-result">
            <div role="status">
              <strong>{typeof result.pocket === 'number' ? '' : result.pocket} {result.delta > 0 ? '+' : ''}{result.delta}</strong>
              {winner ? `${name} wins with ${result.points} points!` :
                result.message || `${name} · ${result.points} of ${goal} points`}
            </div>
            <Button autoFocus variant="primary" onClick={() => reset(winner)}>
              {winner ? 'Play again' : `Next player · ${players[(turn + 1) % count].name}`}
            </Button>
          </div>}
        </div>
      </div>
      <GameActions effects={effects} finished={winner} restart={() => reset(true)} onHelp={onHelp}
        action={flight || scores !== empty ? <strong className="plinko-goal">First to {goal}</strong> :
          <Select aria-label="Players" value={count}
          onChange={event => setCount(Number(event.target.value))}>
          {[2, 3, 4].map(n => <option key={n} value={n}>{n} players</option>)}
        </Select>} />
    </section>
  );
}
