import { Circle, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { aim, foul, goal, launch, lines, radius, roundScore, shoot, tickMs, type Player, type Puck } from '../domain/shuffleboard';
import { useWallPageActive } from '../lib/wallPageActivity';
import { Button } from '../ui/Controls';
import { GameFrame } from './GameFrame';
import { useGameEffects } from './useGameEffects';
import './shuffleboard.css';

const rest = aim(0, 0);
const zero = { X: 0, O: 0 };

function Disc({ x, y, player, angle = 0, shadow = true }: Puck & { shadow?: boolean }) {
  const Mark = player === 'X' ? X : Circle;
  return (
    <g transform={`translate(${x} ${y})`} fill={player === 'X' ? 'var(--accent)' : 'var(--pink)'}>
      {shadow && <circle cy="4" r={radius} fill="var(--shadow)" />}
      <circle r={radius} stroke="var(--accent-on)" strokeWidth="2" />
      <circle r="19" fill="none" stroke="var(--accent-on)" opacity=".45" />
      <g transform={`rotate(${angle * 180 / Math.PI})`}>
        <path d="M-5 -18.33 A19 19 0 0 1 5 -18.33" fill="none" stroke="var(--accent-on)" strokeWidth="3" strokeLinecap="round" />
        <Mark x="-14" y="-14" size={28} strokeWidth={3} color="var(--accent-on)" />
      </g>
    </g>
  );
}

// The sprite is 60 lane units wide. Percentage translations scale with the board.
function position({ x, y, opacity = 1 }: Puck) {
  return {
    transform: `translate(${x * 100 / 60 - 50}%, ${y * 100 / 60 - 50}%) scale(${.55 + .45 * opacity})`,
    opacity,
  };
}

function animateTrack(sprite: Element, track: Puck[]) {
  const first = track[0];
  const options = { duration: (track.length - 1) * tickMs, fill: 'forwards' as const };
  const animations: Animation[] = [];
  if (track.some(({ x, y, opacity }) => x !== first.x || y !== first.y || opacity !== undefined)) {
    animations.push(sprite.animate(track.map(position), options));
  }
  if (track.some(({ angle }) => angle !== first.angle)) {
    animations.push(sprite.firstElementChild!.animate(
      track.map(({ angle }) => ({ transform: `rotate(${angle ?? 0}rad)` })), options,
    ));
  }
  return animations;
}

function Lane() {
  return (
    <>
      <rect x="16" y="16" width="448" height="868" rx="14" fill="var(--surface)" stroke="var(--line-subtle)" strokeWidth="3" />
      {lines.map((y, i) => (
        <g key={y}>
          <rect x="17" y={lines[i - 1] ?? 17} width="446" height={y - (lines[i - 1] ?? 17)} fill="var(--accent)" opacity={.12 - i * .04} />
          <path d={`M16 ${y}H464`} stroke="var(--text-muted)" strokeWidth="2" opacity=".6" />
          <text x="240" y={y - 37} textAnchor="middle" fontSize="58" fontWeight="700" fill="var(--text-muted)" opacity=".7">{3 - i}</text>
        </g>
      ))}
      <path d={`M16 ${foul}H464`} stroke="var(--text-muted)" strokeWidth="3" strokeDasharray="12 10" opacity=".65" />
      <path d="M240 744v78m-15-15 15 15 15-15" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" opacity=".5" />
    </>
  );
}

export function Shuffleboard({ onHelp }: { onHelp: () => void }) {
  const active = useWallPageActive();
  const effects = useGameEffects(active);
  const { sound, setCelebrating } = effects;
  const [scores, setScores] = useState(zero);
  const [round, setRound] = useState(1);
  const [shots, setShots] = useState(0);
  const [board, setBoard] = useState<Puck[]>([]);
  const [playback, setPlayback] = useState<ReturnType<typeof shoot> | null>(null);
  const sprites = useRef<HTMLDivElement>(null);
  const [feedback, setFeedback] = useState('');
  const [pull, setPull] = useState(rest);
  const animations = useRef<Animation[]>([]);
  const drag = useRef<{ id: number; x: number; y: number; scale: number } | null>(null);
  const complete = shots === 8;
  const turn: Player = (round + (complete ? 1 : shots)) % 2 ? 'X' : 'O';
  const winner = scores.X >= goal ? 'X' : scores.O >= goal ? 'O' : undefined;
  const blocked = !active || complete || !!playback;
  const points = roundScore(board);
  const lead = points.X ? 'X' : points.O ? 'O' : undefined;

  function cancel() {
    drag.current = null;
    setPull(rest);
  }

  useEffect(() => {
    if (!active) cancel();
  }, [active]);

  useLayoutEffect(() => {
    if (!playback || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Let Chromium interpolate transforms without running React on every frame.
    const running = playback.tracks.flatMap((track, i) => animateTrack(sprites.current!.children[i], track));
    animations.current = running;
    return () => {
      for (const animation of running) animation.cancel();
      animations.current = [];
    };
  }, [playback]);

  useLayoutEffect(() => {
    if (!playback || !active) return;
    const { end, short, off } = playback;
    const running = animations.current;
    const reduced = running.length === 0;
    function finish() {
      if (short) setFeedback('Short of the line');
      else if (off) setFeedback('Puck off the table');
      else setFeedback('');
      setBoard(end);
      setPlayback(null);
      setShots(shots + 1);
      if (shots === 7) {
        const earned = roundScore(end);
        const next = { X: scores.X + earned.X, O: scores.O + earned.O };
        setScores(next);
        if (!reduced && Math.max(next.X, next.O) >= goal) setCelebrating(true);
      }
    }
    if (reduced) {
      const handle = requestAnimationFrame(finish);
      return () => cancelAnimationFrame(handle);
    }

    const pending = running.filter((animation) => animation.playState !== 'finished');
    if (!pending.length) {
      finish();
      return;
    }
    let remaining = pending.length;
    for (const animation of pending) {
      animation.onfinish = () => { if (--remaining === 0) finish(); };
      if (animation.playState === 'paused') animation.play();
    }
    return () => {
      for (const animation of pending) {
        animation.onfinish = null;
        if (animation.playState === 'running') animation.pause();
      }
    };
  }, [active, playback, shots, scores, setCelebrating]);

  function startRound(restart: boolean) {
    cancel();
    setPlayback(null);
    setFeedback('');
    setBoard([]);
    setRound(restart ? 1 : round + 1);
    setShots(0);
    if (restart) {
      setScores(zero);
      setCelebrating(false);
    }
  }

  function readPull(event: PointerEvent) {
    const start = drag.current;
    if (start?.id !== event.pointerId) return;
    return aim((event.clientX - start.x) * start.scale, (event.clientY - start.y) * start.scale);
  }

  function release(shot: typeof pull) {
    cancel();
    if (blocked || !shot.ready) return;
    setFeedback('');
    setPlayback(shoot(board, turn, shot));
    sound(turn);
  }

  return (
    <GameFrame onHelp={onHelp} title="Shuffleboard" className="shuffleboard" turn={turn} finished={!!winner} winner={winner}
      turnLabel={complete ? `${turn} starts next` : undefined}
      effects={effects} scores={scores} goal={goal} restart={() => startRound(true)} action={null}>
      <div className="shuffle-status" role="status">
        Round {round} · {complete ? (lead ? `${lead} +${points[lead]}` : 'No points') : `Puck ${1 + Math.floor(shots / 2)} of 4`}
      </div>
      <div className="shuffle-stage">
        <div className="shuffle-board">
          <svg viewBox="0 0 480 900" aria-hidden="true">
            <Lane />
            {!playback && board.map((puck, index) => <Disc key={index} {...puck} />)}
            {!complete && !playback && <>
              <g fill="none" stroke="currentColor" strokeWidth="4">
                <circle cx="240" cy="680" r="40" opacity=".3" />
                {pull.ready && <>
                  <circle cx="240" cy="680" r="40" pathLength="100" strokeWidth="7"
                    transform="rotate(-90 240 680)" strokeDasharray={`${pull.power * 100} 100`} />
                  <path d={`M240 680l${pull.x} ${pull.y}`} opacity=".6" />
                  <path d="M240 680v-116" strokeDasharray="1 13" strokeLinecap="round" strokeWidth="6"
                    transform={`rotate(${-Math.atan2(pull.x, pull.y) * 180 / Math.PI} 240 680)`} />
                </>}
              </g>
              <Disc x={launch.x + pull.x} y={launch.y + pull.y} player={turn} />
            </>}
          </svg>
          {playback && <div className="shuffle-sprites" ref={sprites} aria-hidden="true">
            {playback.tracks.map(([first], index) => (
              <div key={index} style={position(first)}>
                <svg viewBox="-30 -30 60 60" style={{ transform: `rotate(${first.angle ?? 0}rad)` }}>
                  <Disc x={0} y={0} player={first.player} shadow={false} />
                </svg>
              </div>
            ))}
          </div>}
          {complete && !winner && <Button variant="primary" className="shuffle-next" onClick={() => startRound(false)}>Next round</Button>}
          {!complete && <Button className="shuffle-launch" data-wall-swipe="local" aria-disabled={blocked}
            aria-label="Aim with arrow keys, Enter to shoot, Escape to cancel"
            onPointerDown={(event) => {
              if (blocked || drag.current || event.button !== 0 || !event.isPrimary) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY,
                scale: 480 / event.currentTarget.parentElement!.getBoundingClientRect().width };
              setFeedback('');
              setPull(rest);
            }}
            onPointerMove={(event) => {
              const shot = readPull(event);
              if (shot) setPull(shot);
            }}
            onPointerUp={(event) => {
              const shot = readPull(event);
              if (shot) release(shot);
            }}
            onLostPointerCapture={(event) => { if (drag.current?.id === event.pointerId) cancel(); }}
            onPointerCancel={(event) => { if (drag.current?.id === event.pointerId) cancel(); }}
            onKeyDown={(event) => {
              if (blocked || drag.current) return;
              const { x, y } = pull;
              switch (event.key) {
                case 'ArrowLeft': setPull(aim(x + 2, y)); break;
                case 'ArrowRight': setPull(aim(x - 2, y)); break;
                case 'ArrowUp': setPull(aim(x, y + 2)); break;
                case 'ArrowDown': setPull(aim(x, y - 2)); break;
                case 'Escape': cancel(); break;
                case 'Enter': case ' ': release(pull); break;
                default: return;
              }
              event.preventDefault();
            }} />}
        </div>
      </div>
      <div className="shuffle-hint" role="status">
        {complete ? 'Round over' : playback ? 'Pucks in play…' : pull.ready ? 'Release to shoot · Center to cancel'
          : feedback || 'Pull down for power, angle to aim'}
      </div>
    </GameFrame>
  );
}
