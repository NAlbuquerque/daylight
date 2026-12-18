import { CircleHelp, RotateCcw, Zap } from 'lucide-react';
import { useEffect, useReducer, useRef, type PointerEvent } from 'react';
import { BoxingTouches, fight, initialFight, phases, type Height } from '../domain/boxing';
import { useWallPageActive } from '../lib/wallPageActivity';
import { Button } from '../ui/Controls';
import { BoxingRing } from './BoxingRing';
import './boxing.css';

const heights: Height[] = ['high', 'mid', 'low'];

export function Boxing({ onHelp }: { onHelp: () => void }) {
  const active = useWallPageActive();
  const [state, dispatch] = useReducer(fight, initialFight);
  const { phase, impact, guard, blocked, you, pulse, power, last } = state;
  const over = !you || !pulse;
  const touches = useRef(new BoxingTouches());
  const space = useRef(false);

  function release() {
    touches.current.clear();
    space.current = false;
    dispatch({ type: 'guard', value: false });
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
    const timer = setTimeout(() => dispatch({ type: 'advance' }), phases[phase].duration);
    return () => clearTimeout(timer);
  }, [active, phase, over]);

  useEffect(() => {
    if (!active || !impact) return;
    const timer = setTimeout(() => dispatch({ type: 'recover' }), impact === 'super' ? 420 : 180);
    return () => clearTimeout(timer);
  }, [active, impact, last]);

  function swipe(e: PointerEvent<HTMLDivElement>) {
    const punch = touches.current.move(e.pointerId, e.clientX, e.clientY, Math.min(42, e.currentTarget.clientWidth * .06));
    if (punch) dispatch({ type: 'punch', ...punch, time: performance.now() });
  }

  function lift(e: PointerEvent<HTMLDivElement>) {
    touches.current.end(e.pointerId);
    dispatch({ type: 'guard', value: space.current || touches.current.guarding });
  }

  const message = !pulse ? 'You win!' : !you ? 'Pulse wins' : phase === 'strike' ? blocked ? 'Blocked!' : '−16'
    : guard ? 'Guard up' : phase === 'windup' ? 'Block now!' : impact === 'super' ? 'Double uppercut!'
    : impact === 'deflected' ? 'Change height' : phase === 'counter' && blocked ? 'Counter!'
    : phase === 'ready' ? 'Swipe to fight' : power === 100 ? 'Swipe both up!' : 'Two fingers on one side to block';

  return <section className="boxing" aria-label="Boxing" data-active={active} data-phase={phase} data-impact={impact} data-over={over}>
    <header>
      <div>You<meter min="0" max="100" value={you} aria-label="Your health" /></div>
      <Button aria-label="How to play Boxing" onClick={onHelp}><CircleHelp /></Button>
      <Button aria-label="Restart Boxing" onClick={() => { release(); dispatch({ type: 'reset' }); }}><RotateCcw /></Button>
      <div>Pulse<meter min="0" max="100" value={pulse} aria-label="Pulse health" /></div>
    </header>
    <div className="boxing-play" role="application" aria-label="Boxing ring. Swipe or use Q A Z and P L M to punch. Hold Space to guard."
      tabIndex={0} data-wall-swipe="local" onContextMenu={e => e.preventDefault()}
      onPointerDown={e => {
        if (over || e.button !== 0) return;
        const zone = e.currentTarget;
        zone.setPointerCapture(e.pointerId);
        const rect = zone.getBoundingClientRect();
        touches.current.start(e.pointerId, e.clientX < rect.left + rect.width/2 ? 'left' : 'right', e.clientX, e.clientY);
        dispatch({ type: 'guard', value: space.current || touches.current.guarding });
      }}
      onPointerMove={swipe} onPointerUp={e => { swipe(e); lift(e); }} onPointerCancel={lift} onLostPointerCapture={lift}
      onBlur={release}
      onKeyDown={e => {
        const index = 'qazplm'.indexOf(e.key.toLowerCase());
        if (index < 0 && e.key !== ' ') return;
        e.preventDefault();
        if (e.repeat) return;
        if (index < 0) {
          space.current = true;
          dispatch({ type: 'guard', value: true });
        } else dispatch({ type: 'punch', hand: index < 3 ? 'left' : 'right', height: heights[index%3], time: performance.now() });
      }}
      onKeyUp={e => {
        if (e.key === ' ') {
          space.current = false;
          dispatch({ type: 'guard', value: touches.current.guarding });
        }
      }}>
      {active && <BoxingRing state={state} />}
      <strong role="status">{message}</strong>
      <div className="boxing-zones">
        <div>Left<span>↑ High&emsp;→ Mid&emsp;↓ Low</span></div>
        <div>Right<span>↑ High&emsp;← Mid&emsp;↓ Low</span></div>
      </div>
      <div className="boxing-power"><Zap fill="currentColor" /> Super <meter aria-label="Super charge" min="0" max="100" value={power} /></div>
    </div>
    {over && <Button className="boxing-again" onClick={() => dispatch({ type: 'reset' })}>Rematch</Button>}
  </section>;
}
