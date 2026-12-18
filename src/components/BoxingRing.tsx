import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { expression, lipPoint, lipSteps } from './boxing/expression';
import type { createRing } from './boxing/scene';
import { incoming as nextAttack, secondGuard, type Fight } from '../domain/boxing';

function Glove({ blue = false }: { blue?: boolean }) {
  return <g fill={blue ? 'url(#box-blue)' : 'url(#box-pink)'} stroke={blue ? '#96e6ff' : '#ff9cce'} strokeWidth="6">
    <rect x="-49" y="32" width="102" height="66" rx="22" />
    <path d="M-48 75Q0 52 52 75" fill="none" strokeWidth="4" />
    <path d="M-56 45C-86 18-87-72-33-84C22-98 54-72 52-24C87-31 96 23 53 51Q2 28-56 45Z" />
    <path d="M52-24Q34-19 39 1" fill="none" />
    <path d="M-59-28Q-57-64-20-67" stroke="#fff" strokeOpacity=".6" fill="none" strokeWidth="9" />
  </g>;
}

export function BoxingRing({ state }: { state: Fight }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef(state);
  const ring = useRef<ReturnType<typeof createRing> | null>(null);
  const [fallback, setFallback] = useState(false);

  useLayoutEffect(() => {
    current.current = state;
    ring.current?.schedule();
  }, [state]);

  useEffect(() => {
    const target = canvas.current;
    if (!target || fallback) return;
    let cancelled = false;
    function unavailable() { if (!cancelled) setFallback(true); }
    target.addEventListener('webglcontextlost', unavailable);
    import('./boxing/scene').then(({ createRing }) => {
      if (!cancelled) ring.current = createRing(target, () => current.current);
    }).catch(unavailable);
    return () => {
      cancelled = true;
      target.removeEventListener('webglcontextlost', unavailable);
      ring.current?.dispose();
      ring.current = null;
    };
  }, [fallback]);

  if (!fallback) return <canvas className="boxing-ring" ref={canvas} aria-hidden="true" />;
  return <FlatRing state={state} />;
}

function FlatRing({ state }: { state: Fight }) {
  const { phase, guard, impact, last } = state;
  const incoming = nextAttack(state);
  const levels = { high: 196, mid: 343, low: 475 };
  const spare = secondGuard(state);
  const targets = { low: 350, mid: 267, high: 154 };
  const pose = expression(state, impact ? 0 : Infinity, 0);
  const mouth = Array.from({ length: lipSteps }, (_, i) => {
    const { x, y } = lipPoint(pose, i);
    return `${310 + x * 280},${133 - y * 280}`;
  }).join(' ');
  return <svg className="boxing-ring" viewBox="0 0 600 680" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
    <defs>
      {(['pink','blue'] as const).map(color => <radialGradient key={color} id={'box-' + color} cx=".34" cy=".26" r=".8">
        <stop stopColor={color === 'pink' ? '#ff3e99' : '#2289ef'} />
        <stop offset=".72" stopColor={color === 'pink' ? '#690032' : '#001c4b'} />
        <stop offset="1" stopColor={color === 'pink' ? '#ed146c' : '#0963dc'} />
      </radialGradient>)}
      <radialGradient id="box-mat">
        <stop stopColor="#ad2ade" /><stop offset=".42" stopColor="#471060" /><stop offset="1" stopColor="#000" />
      </radialGradient>
      <linearGradient id="box-band" x2="0" y2="1">
        <stop stopColor="#ffb4db" /><stop offset=".5" stopColor="#ff2a91" /><stop offset="1" stopColor="#a20054" />
      </linearGradient>
    </defs>
    <ellipse cx="300" cy="491" rx="430" ry="189" fill="url(#box-mat)" />
    <g className="boxing-ropes">
      {Array.from({length: 48}, (_, i) => <circle key={i} cx={i * 83 % 600} cy={143 + i * 53 % 99} r={2+i%4} fill="#c378ff" opacity={.12 + i%5*.09} />)}
      {state.reaction && <g key={state.reaction.time} className="boxing-cameras" fill="white">
        <path d="M62 139l4 23 22 5-22 4-4 23-4-23-22-4 22-5Z" />
        {state.reaction.level > 1 && <path d="M516 168l4 18 18 4-18 4-4 18-4-18-18-4 18-4Z" />}
      </g>}
      {[235,291,347,403].map(y => <path key={y} d={`M0 ${y+ (330-y)*.25} Q300 ${y+20} 600 ${y+ (330-y)*.25}`} stroke="#ac51ec" strokeWidth="5" fill="none"/>)}
      {[30,570].map(x => <rect key={x} x={x-11} y="221" width="22" height="207" rx="9" fill="#291040" stroke="#a649ca" strokeWidth="3" />)}
    </g>
    <ellipse cx="294" cy="529" rx="171" ry="18" fill="#160421" opacity=".45" />
    <g className="boxing-pulse" stroke="#ff79b7" strokeWidth="15" fill="none">
      <path d="M272 364L224 433 206 536M329 357L390 418 358 497" />
      <g strokeWidth="6" fill="url(#box-pink)">
        <path d="M191 506l47 16-10 46q-5 15-85 0-5-29 36-31Z M337 479l43-4 10 25q40 5 40 33-60 9-93-3Z" />
        <path d="M184 527l25 8m-33 2 22 8m188-51-22 7m32 2-20 8" strokeWidth="4" />
      </g>
      <g className="boxing-body">
        <path d="M292 338L310 171M304 221L393 292 434 194M304 221L206 318 164 237" />
        <path d="M255 321L329 321 369 389 315 410 290 382 268 413 211 392Z" strokeWidth="6" fill="url(#box-pink)" />
        <path d="M252 340h21l6-8 6 16 9-25 8 20 6-5h25" stroke="#fff" strokeWidth="4" />
        <g className="boxing-head" transform="rotate(-8 310 124)">
          <circle cx="310" cy="124" r="92" fill="#150315" strokeWidth="10" />
          <path d="M389 100Q469 42 504 80Q465 71 402 128Q455 110 482 157Q440 138 392 139Z M213 85Q310 67 405 92L410 126Q315 107 210 122Z" stroke="none" fill="url(#box-band)" />
          <path d={phase === 'windup' ? 'M254 129l41 22m-29-13 11 13M364 129l-40 22m27-13-11 13' : 'M257 130l33 19q-21 20-33-19M364 130l-33 19q21 20 33-19'} fill="white" stroke="#ffb0d5" strokeWidth="5" />
          <polygon points={mouth} strokeWidth="5" />
        </g>
        <g transform={incoming.hand === 'right' ? 'translate(600 0) scale(-1 1)' : undefined}>
        <g transform={spare && phase !== 'windup' ? `translate(358 ${targets[spare]}) scale(-.92 .92)` : "translate(429 203) rotate(19) scale(-.77 .77)"}><Glove /></g>
        <g className="boxing-jab" style={phase === 'strike' ? { transform: `translate(182px, ${levels[incoming.height]}px) scale(1.7)` } : undefined}><Glove /></g>
        </g>
      </g>
    </g>
    {(['left','right'] as const).map(hand => {
      const punch = state.punches[hand];
      const punching = impact && punch && last && (last.time - punch.time < 120 || impact === 'super');
      const covering = guard?.hand === hand;
      const x = covering ? 182 : punching ? 251 : 62;
      return <g key={hand} transform={hand === 'left' ? undefined : 'translate(600 0) scale(-1 1)'}>
        <g className="boxing-fist" style={{ transform: `translate(${x}px, ${covering ? levels[guard.height] : punching ? targets[punch.height] : 591}px) rotate(${covering ? 6 : 24}deg) scale(${punching ? .85 : 1.27})` }}>
          <path d="M-35 87L-46 250H44L35 87" fill="#032d72" stroke="#75d6ff" strokeWidth="6"/>
          <Glove blue />
        </g>
      </g>;
    })}
    {state.bonusAt !== null && <g className="boxing-stars" key={state.bonusAt} fill="#ffdf53">
      {[212, 300, 388].map(x => <path key={x} transform={`translate(${x} ${x === 300 ? 20 : 42})`} d="M0-22 6-7 23-7 10 4 14 20 0 11-14 20-10 4-23-7-6-7Z" />)}
    </g>}
    {impact && last && !last.missed && <g transform={`translate(300 ${targets[last.height]})`} stroke={impact === 'super' ? '#ffde52' : '#fff'} strokeWidth="5">
      {Array.from({length: 12}, (_, i) => <path key={i} transform={`rotate(${30*i})`} d={i%2 ? 'M0-64v-16' : 'M0-54v-50'}/>)}
    </g>}
  </svg>;
}
