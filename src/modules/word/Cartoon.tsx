import type { Picture } from './pictures';

export function Cartoon({ picture: [mood, caption] }: { picture: Picture }) {
  const sleepy = mood === 'sleep';
  const marks = { shock: '!', sleep: 'z', laugh: 'ha', grump: '#', confused: '?' };
  return <figure>
    <svg viewBox="0 0 400 280" aria-hidden="true" fill="#322447">
      <rect width="400" height="280" rx="26" fill="#e6dcff" />
      <ellipse cx="202" cy="245" rx="125" ry="13" fill="#c9b7ee" />
      <g stroke="#322447" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M148 210v32h-18m118-32v32h18" fill="none" />
        <g transform={mood === 'confused' ? 'rotate(-14 200 146)' : 'rotate(4 200 146)'}>
          <path d="M101 146Q65 58 171 63Q158 46 140 43Q178 30 195 52Q211 20 242 32L220 56Q311 38 304 141Q333 226 206 225Q76 234 101 146Z" fill={mood === 'grump' ? '#ff9979' : '#ffcf58'} />
          <path d="M121 88Q130 78 148 79" stroke="#fff4c9" strokeWidth="10" />
          <path d={mood === 'shock' ? 'M100 159Q53 147 63 104m241 55q47-12 37-55' : 'M99 152q-29 10-22 39m228-39q29 10 22 39'} fill="none" />
          {[-1, 1].map(side => <g key={side} transform={`translate(202 134) scale(${side} 1)`}>
            <ellipse cx="69" cy="23" rx="17" ry="9" fill="#fa786a" stroke="none" />
            {sleepy || mood === 'laugh'
              ? <path d={sleepy ? 'M21 0q17 18 35 0' : 'M21 0q17-21 35 0'} fill="none" />
              : <><circle cx="38" cy="-4" r="24" fill="white" /><circle cx="33" cy="-2" r="7" /></>}
            {mood === 'grump' && <path d="M12-19l48-15" strokeWidth="10" />}
          </g>)}
          {mood === 'laugh' ? <>
            <path d="M161 158Q196 166 241 158C235 222 169 219 161 158Z" />
            <path d="M179 191Q200 173 223 191Q206 213 179 191" fill="#ff8fa1" stroke="none" />
          </> : mood === 'grump' || mood === 'confused'
            ? <path d="M178 184q20-17 41-3" fill="none" />
            : <ellipse cx="202" cy="182" rx={sleepy ? 9 : 20} ry={sleepy ? 7 : 23} />}
        </g>
      </g>
      {[0, 1, 2].map(i => <text key={i} x={308 + i * 21} y={92 - i * 25} fontSize={22 + i * 8} fontWeight="900">{marks[mood]}</text>)}
    </svg>
    <figcaption>“{caption}”</figcaption>
  </figure>;
}
