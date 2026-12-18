import { CircleHelp, RotateCcw, Volume2, VolumeX, Zap } from 'lucide-react';
import { useEffect, useReducer, useRef, type PointerEvent } from 'react';
import {
  attacks,
  blockDamage,
  dodgeWindow,
  duration,
  fight,
  fighting,
  hitDamage,
  incoming,
  initialFight,
  matchesGuard,
  pattern,
  restGloves,
  secondGuard,
  tapsNeeded,
  tired,
  type Fight,
  type Guard,
  type Height,
} from '../domain/boxing';
import { BoxingTouches } from '../domain/boxingTouches';
import { useWallPageActive } from '../lib/wallPageActivity';
import { Button } from '../ui/Controls';
import { BoxingRing } from './BoxingRing';
import { reactionDuration } from './boxing/expression';
import { useBoxingSound } from './boxing/useBoxingSound';
import './boxing.css';

const heights: Height[] = ['high', 'mid', 'low'];

function fightMessage(state: Fight) {
  const { phase, impact, guard, dodge, blocked, dodged, last } = state;
  if (state.result) {
    const { winner, reason } = state.result;
    return winner === 'Draw'
      ? 'Draw on points'
      : `${winner === 'You' ? 'You win' : 'Pulse wins'} by ${reason}`;
  }
  if (phase === 'ready') return 'Tap the ring or press Space to start';
  if (phase === 'walk') return 'Get ready!';
  if (phase === 'rising') return state.you ? 'Pulse is getting up' : 'Back on your feet!';
  if (phase === 'rush') return `Super ×${state.combo} · Keep punching!`;
  if (phase === 'break') return `Round ${state.round + 1} coming up · +25 health`;
  if (phase === 'down') return state.you ? 'Pulse is down!' : 'Tap to get up!';
  if (phase === 'strike')
    return dodged ? 'Dodged!' : blocked ? `Blocked −${blockDamage}` : `Hit −${hitDamage}`;
  if (phase === 'retreat')
    return (
      pattern(state)
        .map((i) => attacks[i].name)
        .join(' → ') + ' coming'
    );
  if (phase === 'set') return `Gloves up · ${incoming(state).hand} ${incoming(state).name} next`;
  if (phase === 'windup') {
    const attack = incoming(state);
    const cue = matchesGuard(guard, attack) ? 'Covered' : attack.name === 'Hook' ? '↓ Duck' : '↔ Sway';
    return `${attack.hand} ${attack.height} ${attack.name} · ${cue}`;
  }
  if (dodge) return dodge.direction === 'duck' ? 'Ducking' : 'Sway ' + dodge.direction;
  if (guard) return `Guard · ${guard.hand} ${guard.height}`;
  if (tired(state)) return 'Tired · Rest or dodge';
  if (impact === 'deflected') return last?.missed ? 'Out of reach!' : 'Pulse blocked!';
  if (phase === 'cover') return 'Pulse covers up · Wait';
  if (phase === 'counter' && (blocked || dodged)) return 'Counter now!';
  if (phase === 'stagger' && last?.precision) return 'Perfect timing! +6';
  if (phase === 'stagger' && last?.counter) return 'Counter hit!';
  if (state.power === 100) return 'Swipe both sides up!';
  if (state.cover) {
    const other = secondGuard(state);
    const aim = heights.find((height) => height !== state.cover && height !== other);
    return `Guarding ${state.cover}${other ? ' + ' + other : ''} · Aim ${aim}`;
  }
  if (phase === 'stagger') return 'Staggered · Hit again!';
  return '1 finger light · 2 heavy';
}

export function Boxing({ onHelp }: { onHelp: () => void }) {
  const active = useWallPageActive();
  const [state, dispatch] = useReducer(fight, initialFight);
  const { phase, impact, dodge, dodged, you, pulse, power, last } = state;
  const { muted, toggleMuted, unlock, close, swing } = useBoxingSound(active, state);
  const attack = incoming(state);
  const phaseDuration = duration(state);
  const over = phase === 'over';
  const running = fighting(state);
  const exhausted = tired(state);
  const counting = phase === 'down' || state.result?.reason === 'KO';
  const pending = state.pending[0];
  const touches = useRef(new BoxingTouches());
  const playArea = useRef<HTMLDivElement>(null);
  const keyboardGuard = useRef<Guard | null>(null);

  function syncGuard() {
    dispatch({ type: 'guard', value: keyboardGuard.current ?? touches.current.guard });
  }

  function release() {
    touches.current.clear();
    keyboardGuard.current = null;
    dispatch({ type: 'guard', value: null });
    dispatch({ type: 'center' });
  }

  useEffect(() => {
    if (!active) return;
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('blur', release);
      release();
    };
  }, [active]);

  useEffect(() => {
    if (!running) release();
  }, [running]);

  useEffect(() => {
    if (!active || !state.fatigue) return;
    const timer = setTimeout(() => dispatch({ type: 'rest' }), restGloves);
    return () => clearTimeout(timer);
  }, [active, state.fatigue, last]);

  useEffect(() => {
    if (!active || !running) return;
    const clock = setInterval(() => dispatch({ type: 'tick' }), 1000);
    return () => clearInterval(clock);
  }, [active, running]);

  useEffect(() => {
    if (!active || !pending) return;
    const timer = setTimeout(
      () => dispatch({ type: 'land', swing: pending }),
      Math.max(0, pending.due - performance.now()),
    );
    return () => clearTimeout(timer);
  }, [active, pending]);

  useEffect(() => {
    if (!active || !phaseDuration) return;
    const whoosh = phase === 'windup' ? setTimeout(swing, phaseDuration - 135) : undefined;
    const timer = setTimeout(
      () => dispatch({ type: 'advance', time: performance.now(), pause: Math.random() < 0.5 ? 0 : 1 }),
      phaseDuration,
    );
    return () => {
      clearTimeout(timer);
      clearTimeout(whoosh);
    };
  }, [active, phase, phaseDuration, state.count, swing]);

  useEffect(() => {
    if (!active || !dodge || dodged || phase === 'windup' || phase === 'set') return;
    const timer = setTimeout(() => dispatch({ type: 'center' }), dodgeWindow);
    return () => clearTimeout(timer);
  }, [active, dodge, dodged, phase]);

  useEffect(() => {
    if (!active || !impact) return;
    const timer = setTimeout(() => dispatch({ type: 'recover' }), reactionDuration(last));
    return () => clearTimeout(timer);
  }, [active, impact, last]);

  function swipe(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const punch = touches.current.move(e.pointerId, e.clientX - rect.left, e.clientY, rect.width);
    if (!punch) {
      if (touches.current.guard) syncGuard();
      return;
    }
    const time = performance.now();
    dispatch(
      'dodge' in punch ? { type: 'dodge', direction: punch.dodge, time } : { type: 'punch', ...punch, time },
    );
  }

  function lift(e: PointerEvent<HTMLDivElement>) {
    touches.current.end(e.pointerId);
    syncGuard();
  }

  return (
    <section
      className="boxing"
      aria-label="Boxing"
      data-active={active}
      data-phase={phase}
      data-guard={state.guard?.hand}
      data-target={phase === 'windup' ? attack.hand : undefined}
      data-covered={matchesGuard(state.guard, attack)}
      data-dodge={dodge?.direction}
      data-attack={attack.name}
      data-impact={impact}
      data-over={over}
      data-down={!you ? 'you' : !pulse ? 'pulse' : undefined}
      data-cover={state.cover}
      data-tired={exhausted}
    >
      <header>
        <div>
          You <small>{state.youDown} down</small>
          <meter min="0" max="100" value={you} aria-label="Your health" />
        </div>
        <Button shape="circle" aria-label="How to play Boxing" onClick={onHelp}>
          <CircleHelp />
        </Button>
        <Button
          shape="circle"
          aria-label={muted ? 'Enable boxing sound' : 'Mute boxing sound'}
          onClick={toggleMuted}
        >
          {muted ? <VolumeX /> : <Volume2 />}
        </Button>
        <Button
          shape="circle"
          aria-label="Restart Boxing"
          onClick={() => {
            release();
            close();
            dispatch({ type: 'reset' });
          }}
        >
          <RotateCcw />
        </Button>
        <div>
          Pulse <small>{state.pulseDown} down</small>
          <meter min="0" max="100" value={pulse} aria-label="Pulse health" />
        </div>
        <div className="boxing-power" data-full={power === 100}>
          <Zap fill="currentColor" />
          <span>{power === 100 ? 'Both ↑' : 'Super'}</span>
          <meter aria-label="Super charge" min="0" max="100" value={power} />
        </div>
        <b className="boxing-clock">
          Round {state.round}/3&emsp;{Math.floor(state.seconds / 60)}:
          {String(state.seconds % 60).padStart(2, '0')}
        </b>
        <div className="boxing-score">
          Pts&ensp;<span aria-label="Your points">{state.youPoints}</span> –{' '}
          <span aria-label="Pulse points">{state.pulsePoints}</span>
        </div>
      </header>
      <div
        ref={playArea}
        className="boxing-play"
        role="application"
        aria-label="Boxing ring. Tap or press Space to start. Swipe or use Q A Z and P L M to punch. Hold Shift for heavy punches. Tap Space to get up. Use left and right arrows to sway, down to duck, and Space plus arrows to position your guard."
        tabIndex={0}
        data-wall-swipe="local"
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          if (phase === 'down' && !you) dispatch({ type: 'rise' });
          if (phase !== 'ready' && !running) return;
          unlock();
          if (phase === 'ready') return dispatch({ type: 'start' });
          const zone = e.currentTarget;
          zone.setPointerCapture(e.pointerId);
          const rect = zone.getBoundingClientRect();
          touches.current.start(e.pointerId, e.clientX - rect.left, e.clientY, rect.width);
          syncGuard();
        }}
        onPointerMove={swipe}
        onPointerUp={(e) => {
          if (phase !== 'over') unlock();
          swipe(e);
          lift(e);
        }}
        onPointerCancel={lift}
        onLostPointerCapture={lift}
        onBlur={release}
        onKeyDown={(e) => {
          const index = 'qazplm'.indexOf(e.key.toLowerCase());
          const direction =
            e.key === 'ArrowLeft'
              ? 'left'
              : e.key === 'ArrowRight'
                ? 'right'
                : e.key === 'ArrowDown'
                  ? 'duck'
                  : null;
          if (index < 0 && e.key !== ' ' && !direction && !(keyboardGuard.current && e.key === 'ArrowUp'))
            return;
          e.preventDefault();
          if (e.repeat) return;
          if (phase === 'down' && (e.key === ' ' || index >= 0)) dispatch({ type: 'rise' });
          if (phase !== 'ready' && !running) return;
          unlock();
          if (phase === 'ready') return dispatch({ type: 'start' });
          if (e.key === ' ' || keyboardGuard.current) {
            const guard = keyboardGuard.current ?? { hand: 'left', height: 'mid' };
            if (index >= 0)
              keyboardGuard.current = { hand: index < 3 ? 'left' : 'right', height: heights[index % 3] };
            else if (direction === 'left' || direction === 'right')
              keyboardGuard.current = { ...guard, hand: direction };
            else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              const next = heights.indexOf(guard.height) + (e.key === 'ArrowUp' ? -1 : 1);
              keyboardGuard.current = { ...guard, height: heights[next] ?? guard.height };
            } else keyboardGuard.current = guard;
            syncGuard();
          } else if (direction) dispatch({ type: 'dodge', direction, time: performance.now() });
          else
            dispatch({
              type: 'punch',
              hand: index < 3 ? 'left' : 'right',
              height: heights[index % 3],
              heavy: e.shiftKey,
              time: performance.now(),
            });
        }}
        onKeyUp={(e) => {
          if (e.key === ' ') {
            keyboardGuard.current = null;
            syncGuard();
          }
        }}
      >
        {active && <BoxingRing state={state} />}
        {phase === 'windup' && (
          <div className="boxing-opening">
            Open · {attack.hand} {attack.opening}
          </div>
        )}
        {active && (phase === 'windup' || phase === 'rush') && (
          <div
            className="boxing-tell"
            key={phase + state.step}
            style={{ animationDuration: phaseDuration + 'ms' }}
          />
        )}
        {counting && (
          <div className="boxing-call" key={state.count}>
            {state.count || 'Down!'}
            {!you && !over && (
              <span>
                Tap to rise · {state.taps}/{tapsNeeded(state)}
              </span>
            )}
          </div>
        )}
        {(phase === 'walk' || phase === 'break' || over) && (
          <div className="boxing-count">
            {phase === 'walk'
              ? `Round ${state.round}`
              : phase === 'break'
                ? `End of round ${state.round}`
                : state.result?.reason}
          </div>
        )}
        <strong role="status">{fightMessage(state)}</strong>
        <div className="boxing-zones">
          <div>
            {exhausted ? 'Tired' : 'Left'}
            <span>↑ High&emsp;↔ Mid&emsp;↓ Low</span>
            <span>2 ↑ Uppercut</span>
          </div>
          <div>
            {state.guard ? state.guard.hand + ' ' + state.guard.height : (dodge?.direction ?? 'Defense')}
            <span>1 drag · Guard</span>
            <span>2 ↔ Sway&emsp;↓ Duck</span>
          </div>
          <div>
            {exhausted ? 'Tired' : 'Right'}
            <span>↑ High&emsp;↔ Mid&emsp;↓ Low</span>
            <span>2 ↑ Uppercut</span>
          </div>
        </div>
      </div>
      {over && (
        <Button
          className="boxing-again"
          onClick={() => {
            unlock();
            playArea.current?.focus();
            dispatch({ type: 'reset' });
            dispatch({ type: 'start' });
          }}
        >
          Rematch
        </Button>
      )}
    </section>
  );
}
