export function Fireworks() {
  return <svg className="party-sky" viewBox="0 0 600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <g id="party-burst">
        {Array.from({ length: 44 }, (_, i) => <path key={i} transform={`rotate(${i * 360 / 44})`}
          d={`M0 -28v-${35 + (i * 31 % 64)} m0 -8v-3`} stroke="currentColor" strokeWidth={i % 3 ? 1 : 2} />)}
      </g>
    </defs>
    <use href="#party-burst" x="40" y="114" />
    <use href="#party-burst" x="554" y="275" />
    <use href="#party-burst" x="78" y="684" />
    <use href="#party-burst" x="545" y="927" />
    {Array.from({ length: 112 }, (_, i) => <circle key={i} fill="currentColor"
      cx={i * 137 % 600} cy={i * i * 17 % 997} r={i % 5 ? 0.9 : 2} />)}
  </svg>;
}

export function Confetti() {
  return <div className="party-confetti" aria-hidden="true">
    {Array.from({ length: 58 }, (_, i) => <i key={i} style={{
      left: (i * 47 % 100) + '%', animationDelay: (i * 17 % 31) / 10 + 's',
      animationDuration: (3 + i % 4) + 's',
    }} />)}
  </div>;
}
