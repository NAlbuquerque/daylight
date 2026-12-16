import { Circle, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { aim, cups, judgeToss, origin, type Player, type Point } from '../domain/cupToss';
import { useWallPageActive } from '../lib/wallPageActivity';
import { Button } from '../ui/Controls';
import { GameFrame } from './GameFrame';
import { useGameEffects } from './useGameEffects';
import './cup-toss.css';

const rest = aim(0, 0);
const empty = { X: [] as number[], O: [] as number[] };
const flightMs = 540;

export function CupToss() {
  const active = useWallPageActive();
  const effects = useGameEffects(active);
  const { sound, setCelebrating } = effects;
  const [scores, setScores] = useState({ X: 0, O: 0 });
  const [turn, setTurn] = useState<Player>('X');
  const [cleared, setCleared] = useState(empty);
  const [pull, setPull] = useState(rest);
  const [flight, setFlight] = useState<Point | null>(null);
  const [result, setResult] = useState('');
  const drag = useRef<{ id: number; x: number; y: number; scale: number } | null>(null);
  const finished = cleared[turn].length === cups.length;
  const blocked = !active || finished || !!flight;
  const Mark = turn === 'X' ? X : Circle;

  function cancel() {
    drag.current = null;
    setPull(rest);
  }

  useEffect(() => {
    if (!active) cancel();
  }, [active]);

  useEffect(() => {
    if (!active || !flight) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => {
      const { hit, rim } = judgeToss(flight, cleared[turn]);
      setFlight(null);
      setResult(rim ? 'Off the rim!' : hit < 0 ? turn + ' missed' : turn + ' scored!');
      if (hit >= 0) {
        sound(turn);
        const next = [...cleared[turn], hit];
        setCleared({ ...cleared, [turn]: next });
        if (next.length === cups.length) {
          setScores((previous) => ({ ...previous, [turn]: previous[turn] + 1 }));
          setCelebrating(!reduced);
          return;
        }
      }
      setTurn(turn === 'X' ? 'O' : 'X');
    }, (reduced ? 0 : flightMs) + 220);
    return () => window.clearTimeout(timer);
  }, [active, flight, cleared, turn, sound, setCelebrating]);

  function restart() {
    cancel();
    setFlight(null);
    setResult('');
    setCleared(empty);
    setTurn('X');
    setCelebrating(false);
  }

  function readPull(event: PointerEvent) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    return aim((event.clientX - start.x) * start.scale, (event.clientY - start.y) * start.scale);
  }

  function release(shot: typeof pull) {
    cancel();
    if (!blocked && shot.ready) setFlight(shot.target);
  }

  const target = flight ?? pull.target;
  const ball = flight ? origin : { x: origin.x + pull.x, y: origin.y + pull.y };
  const preview = pull.ready && !flight;
  return (
    <GameFrame title="Cup Toss" className="cup-toss" turn={turn} finished={finished} winner={finished ? turn : undefined}
      effects={effects} scores={scores} resetScores={() => setScores({ X: 0, O: 0 })} restart={restart} action={null}>
      <div className="cup-instruction" role="status">
        {finished ? 'All cups cleared!' : flight ? 'Ball in the air…' : preview ? 'Release to toss · Center to cancel' : 'Pull down for power, angle to aim'}
      </div>
      <div className="cup-stage">
        <div className="cup-board">
          <div className="cup-progress" aria-live="polite">
            <span>X {cleared.X.length}/10</span>
            <span>{result}</span>
            <span>O {cleared.O.length}/10</span>
          </div>
          <svg viewBox="0 0 600 800" aria-hidden="true">
            {cups.map(({ x, y }, index) => (
              <g key={index} transform={`translate(${x} ${y})`}>
                {cleared[turn].includes(index) ? (
                  <ellipse rx="42" ry="33" stroke="var(--line-subtle)" strokeWidth="3" strokeDasharray="6 6" fill="var(--canvas)" />
                ) : (
                  <>
                    <path d="M-44 0 L-36 28 A36 26 0 0 0 36 28 L44 0Z" fill="currentColor" />
                    <ellipse rx="44" ry="34" fill="currentColor" />
                    <ellipse rx="38" ry="28" fill="var(--canvas)" stroke="var(--accent-on)" strokeWidth="4" />
                    <ellipse rx="36" ry="26" fill="currentColor" opacity=".22" />
                    <path d="M-32 7 Q-27 -23 0 -22" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" opacity=".5" />
                  </>
                )}
              </g>
            ))}
            {!finished && <>
              <g fill="none" stroke="currentColor" strokeWidth="4">
                <circle cx={origin.x} cy={origin.y} r="52" opacity=".35" />
                <path d="M300 605v100 m-18 -18 18 18 18 -18" strokeLinecap="round" strokeLinejoin="round" opacity=".45" />
                {preview && <>
                  <path d={`M${ball.x} ${ball.y} L300 530`} strokeWidth="8" opacity=".45" />
                  <path d={`M300 530 L${pull.guide.x} ${pull.guide.y}`} strokeDasharray="1 15" strokeLinecap="round" strokeWidth="6" />
                  <circle cx={origin.x} cy={origin.y} r="52" pathLength="100" strokeWidth="8"
                    transform="rotate(-90 300 530)" strokeDasharray={`${pull.power * 100} 100`} />
                </>}
              </g>
              <g transform={`translate(${ball.x} ${ball.y})`}>
                <g className={flight ? 'cup-flight' : undefined} style={{
                  '--dx': (target.x - origin.x) + 'px', '--dy': (target.y - origin.y) + 'px',
                  animationDuration: flightMs + 'ms', animationPlayState: active ? 'running' : 'paused',
                } as CSSProperties}>
                  <circle r="40" fill="currentColor" />
                  <Mark x="-24" y="-24" size={48} strokeWidth={3} color="var(--accent-on)" />
                </g>
              </g>
            </>}
          </svg>
          {!finished && <Button className="cup-launch" data-wall-swipe="local" aria-disabled={blocked}
            aria-label="Aim with arrow keys, Enter to toss, Escape to cancel"
            onPointerDown={(event) => {
              if (blocked || drag.current || event.button !== 0 || !event.isPrimary) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY,
                scale: 600 / event.currentTarget.parentElement!.getBoundingClientRect().width };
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
                case 'ArrowLeft': setPull(aim(x + 5, y)); break;
                case 'ArrowRight': setPull(aim(x - 5, y)); break;
                case 'ArrowUp': setPull(aim(x, y + 5)); break;
                case 'ArrowDown': setPull(aim(x, y - 5)); break;
                case 'Escape': cancel(); break;
                case 'Enter': case ' ': release(pull); break;
                default: return;
              }
              event.preventDefault();
            }} />}
        </div>
      </div>
    </GameFrame>
  );
}
