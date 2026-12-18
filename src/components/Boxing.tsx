import { CircleHelp, RotateCcw, Volume2, VolumeX, Zap } from 'lucide-react';
import { useEffect, useReducer, useRef, type PointerEvent } from 'react';
import { attacks, blockDamage, BoxingTouches, dodgeWindow, duration, fight, hitDamage, initialFight, matchesGuard, type Fight, type Guard, type Height } from '../domain/boxing';
import { useWallPageActive } from '../lib/wallPageActivity';
import { Button } from '../ui/Controls';
import { BoxingRing } from './BoxingRing';
import { useBoxingSound } from './boxing/useBoxingSound';
import './boxing.css';

const heights: Height[] = ['high', 'mid', 'low'];

function fightMessage(state: Fight) {
  const { phase, impact, guard, dodge, blocked, dodged, last } = state;
  if (!state.pulse) return 'You win!';
  if (!state.you) return 'Pulse wins';
  if (phase === 'strike') return dodged ? 'Dodged!' : blocked ? `Blocked −${blockDamage}` : `Hit −${hitDamage}`;
  if (dodge) return dodge.direction === 'duck' ? 'Ducking' : 'Sway ' + dodge.direction;
  if (impact === 'super') return 'Double uppercut!';
  if (phase === 'windup') {
    const attack = attacks[state.attack];
    const cue = matchesGuard(guard, attack) ? 'Covered' : attack.name === 'Hook' ? 'Duck' : 'Sway';
    return `${attack.hand} ${attack.height} ${attack.name} · ${cue}`;
  }
  if (guard) return `Guard · ${guard.hand} ${guard.height}`;
  if (impact === 'deflected') return last && last.time < state.coverUntil ? 'Guarded!' : 'Change height';
  if (phase === 'counter' && (blocked || dodged)) return 'Counter now!';
  if (impact && last?.counter) return 'Counter hit!';
  if (phase === 'stagger') return 'Staggered!';
  if (phase === 'ready') return 'Swipe to fight';
  if (impact && state.combo >= 3) return 'Pulse is covering';
  return state.power === 100 ? 'Swipe both up!' : 'Two fingers · Slide to guard';
}

export function Boxing({ onHelp }: { onHelp: () => void }) {
  const active = useWallPageActive();
  const [state, dispatch] = useReducer(fight, initialFight);
  const { phase, impact, dodge, dodged, you, pulse, power, last } = state;
  const { muted, toggleMuted, unlock, close, swing } = useBoxingSound(active, state);
  const attack = attacks[state.attack];
  const phaseDuration = duration(state);
  const over = !you || !pulse;
  const touches = useRef(new BoxingTouches());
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
    if (!active || over || phase === 'ready') return;
    const whoosh = phase === 'windup' ? setTimeout(swing, phaseDuration - 135) : undefined;
    const timer = setTimeout(() => dispatch({ type: 'advance', time: performance.now() }), phaseDuration);
    return () => { clearTimeout(timer); clearTimeout(whoosh); };
  }, [active, phase, phaseDuration, over, swing]);

  useEffect(() => {
    if (!active || !dodge || dodged) return;
    const timer = setTimeout(() => dispatch({ type: 'center' }), dodgeWindow);
    return () => clearTimeout(timer);
  }, [active, dodge, dodged]);

  useEffect(() => {
    if (!active || !impact) return;
    const timer = setTimeout(() => dispatch({ type: 'recover' }), impact === 'super' ? 420 : 180);
    return () => clearTimeout(timer);
  }, [active, impact, last]);

  function swipe(e: PointerEvent<HTMLDivElement>) {
    const punch = touches.current.move(e.pointerId, e.clientX, e.clientY, Math.min(42, e.currentTarget.clientWidth * .06));
    if (!punch) {
      if (touches.current.guard) syncGuard();
      return;
    }
    const time = performance.now();
    dispatch('dodge' in punch ? { type: 'dodge', direction: punch.dodge, time } : { type: 'punch', ...punch, time });
  }

  function lift(e: PointerEvent<HTMLDivElement>) {
    touches.current.end(e.pointerId);
    syncGuard();
  }

  return <section className="boxing" aria-label="Boxing" data-active={active} data-phase={phase} data-guard={state.guard?.hand} data-target={phase === 'windup' ? attack.hand : undefined} data-covered={matchesGuard(state.guard, attack)} data-dodge={dodge?.direction} data-attack={attack.name} data-impact={impact} data-over={over}>
    <header>
      <div>You<meter min="0" max="100" value={you} aria-label="Your health" /></div>
      <Button aria-label="How to play Boxing" onClick={onHelp}><CircleHelp /></Button>
      <Button aria-label={muted ? 'Enable boxing sound' : 'Mute boxing sound'} onClick={toggleMuted}>
        {muted ? <VolumeX /> : <Volume2 />}
      </Button>
      <Button aria-label="Restart Boxing" onClick={() => { release(); close(); dispatch({ type: 'reset' }); }}><RotateCcw /></Button>
      <div>Pulse<meter min="0" max="100" value={pulse} aria-label="Pulse health" /></div>
    </header>
    <div className="boxing-play" role="application" aria-label="Boxing ring. Swipe or use Q A Z and P L M to punch. Use left and right arrows to sway, down to duck, and Space plus arrows to position your guard."
      tabIndex={0} data-wall-swipe="local" onContextMenu={e => e.preventDefault()}
      onPointerDown={e => {
        if (over || e.button !== 0) return;
        unlock();
        const zone = e.currentTarget;
        zone.setPointerCapture(e.pointerId);
        const rect = zone.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        touches.current.start(e.pointerId, x < .5 ? 'left' : 'right', e.clientX, e.clientY, Math.abs(x - .5) <= .1);
        syncGuard();
      }}
      onPointerMove={swipe} onPointerUp={e => { unlock(); swipe(e); lift(e); }} onPointerCancel={lift} onLostPointerCapture={lift}
      onBlur={release}
      onKeyDown={e => {
        const index = 'qazplm'.indexOf(e.key.toLowerCase());
        const direction = e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : e.key === 'ArrowDown' ? 'duck' : null;
        if (index < 0 && e.key !== ' ' && !direction && !(keyboardGuard.current && e.key === 'ArrowUp')) return;
        e.preventDefault();
        if (e.repeat) return;
        unlock();
        if (e.key === ' ' || keyboardGuard.current) {
          const guard = keyboardGuard.current ?? { hand: 'left', height: 'mid' };
          if (index >= 0) keyboardGuard.current = { hand: index < 3 ? 'left' : 'right', height: heights[index % 3] };
          else if (direction === 'left' || direction === 'right') keyboardGuard.current = { ...guard, hand: direction };
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            const next = heights.indexOf(guard.height) + (e.key === 'ArrowUp' ? -1 : 1);
            keyboardGuard.current = { ...guard, height: heights[next] ?? guard.height };
          } else keyboardGuard.current = guard;
          syncGuard();
        } else if (direction) dispatch({ type: 'dodge', direction, time: performance.now() });
        else dispatch({ type: 'punch', hand: index < 3 ? 'left' : 'right', height: heights[index%3], time: performance.now() });
      }}
      onKeyUp={e => {
        if (e.key === ' ') {
          keyboardGuard.current = null;
          syncGuard();
        }
      }}>
      {active && <BoxingRing state={state} />}
      <strong role="status">{fightMessage(state)}</strong>
      <div className="boxing-zones">
        <div>{state.guard?.hand === 'left' ? 'Guard' : '← Sway'}<span>{state.guard?.hand === 'left' ? 'Left · ' + state.guard.height : '↑ High\u2003→ Mid\u2003↓ Low'}</span></div>
        <div>↔<span>↓ Duck</span></div>
        <div>{state.guard?.hand === 'right' ? 'Guard' : 'Sway →'}<span>{state.guard?.hand === 'right' ? 'Right · ' + state.guard.height : '↑ High\u2003← Mid\u2003↓ Low'}</span></div>
      </div>
      <div className="boxing-power"><Zap fill="currentColor" /> Super <meter aria-label="Super charge" min="0" max="100" value={power} /></div>
    </div>
    {over && <Button className="boxing-again" onClick={() => { unlock(); dispatch({ type: 'reset' }); }}>Rematch</Button>}
  </section>;
}
