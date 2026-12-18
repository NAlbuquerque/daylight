export type Hand = 'left' | 'right';
export type Height = 'high' | 'mid' | 'low';
export type Guard = { hand: Hand; height: Height };
export type Dodge = Hand | 'duck';
// One event per clean contact, shared by the ringside cameras and crowd audio.
export type Reaction = { time: number; level: 1 | 2 | 3 | 4 };
export const hitDamage = 10;
export const blockDamage = 2;
export const dodgeWindow = 950;
export const roundSeconds = 60;
export const contact = { high: 125, mid: 145, low: 140, heavy: 285, super: 210 };

// Hands are named from the player's point of view.
export const attacks = [
  { name: 'Jab', hand: 'left', height: 'mid', opening: 'high', windup: 1430 },
  { name: 'Hook', hand: 'right', height: 'high', opening: 'low', windup: 1620 },
  { name: 'Uppercut', hand: 'left', height: 'low', opening: 'high', windup: 1550 },
  { name: 'Jab', hand: 'right', height: 'mid', opening: 'high', windup: 1430 },
  { name: 'Hook', hand: 'left', height: 'high', opening: 'low', windup: 1620 },
  { name: 'Uppercut', hand: 'right', height: 'low', opening: 'high', windup: 1550 },
] as const;

// Teach each tell before combining them. A successful interrupt or counter
// ends the whole string, even if Pulse had more punches lined up.
const sequences = [[0], [1], [2], [0, 1], [3, 4], [5, 0], [4, 3, 2]] as const;
// Indexes into sequences. Later rounds revisit familiar combinations with
// shorter rests and a different order. Only the pause varies, never the tell.
const rounds = [
  [0, 1, 2, 3, 4, 5],
  [3, 2, 4, 6, 0, 5],
  [5, 6, 3, 4, 6, 1],
];
const rests = [
  [1800, 2200],
  [1400, 1900],
  [1150, 1650],
];

export function matchesGuard(guard: Guard | null, attack: Guard) {
  return guard?.hand === attack.hand && guard.height === attack.height;
}

type Phase =
  | 'ready'
  | 'idle'
  | 'retreat'
  | 'set'
  | 'windup'
  | 'strike'
  | 'counter'
  | 'stagger'
  | 'cover'
  | 'down'
  | 'break'
  | 'over';
type Punch = Guard & { time: number; heavy?: boolean };
type Swing = Punch & { special: boolean; due: number };
type Result = { winner: 'You' | 'Pulse' | 'Draw'; reason: 'KO' | 'TKO' | 'Decision' };

export const initialFight = {
  phase: 'ready' as Phase,
  round: 1,
  seconds: roundSeconds,
  result: null as Result | null,
  count: 0,
  taps: 0,
  youDown: 0,
  pulseDown: 0,
  youPoints: 0,
  pulsePoints: 0,
  you: 100,
  pulse: 100,
  power: 0,
  sequence: 0,
  pause: 0 as 0 | 1,
  step: 0,
  guard: null as Guard | null,
  blocked: false,
  dodged: false,
  dodge: null as null | { direction: Dodge; time: number },
  last: null as null | (Swing & { deflected: boolean; counter: boolean; precision: boolean; missed: boolean }),
  punches: {} as Partial<Record<Hand, Swing>>,
  pending: [] as Swing[],
  bonusAt: null as number | null,
  reaction: null as Reaction | null,
  combo: 0,
  cover: null as Height | null,
  impact: '' as '' | 'hit' | 'deflected' | 'super',
};

export type Fight = typeof initialFight;
export type Action =
  | { type: 'advance'; time: number; pause?: 0 | 1 }
  | { type: 'tick' }
  | { type: 'rise' }
  | { type: 'land'; swing: Swing }
  | { type: 'recover' }
  | { type: 'reset' }
  | { type: 'guard'; value: Guard | null }
  | { type: 'dodge'; direction: Dodge; time: number }
  | { type: 'center' }
  | ({ type: 'punch' } & Punch);

export function pattern({ round, sequence }: Fight) {
  return sequences[rounds[round - 1][sequence]];
}

export function incoming(state: Fight) {
  return attacks[pattern(state)[state.step]];
}

export function fighting({ phase }: Fight) {
  return !['ready', 'down', 'over', 'break'].includes(phase);
}

export function duration(state: Fight) {
  switch (state.phase) {
    case 'ready':
    case 'over':
      return 0;
    case 'idle':
      return rests[state.round - 1][state.pause];
    case 'set':
      return 420;
    case 'retreat':
      return 1500;
    case 'windup':
      return incoming(state).windup - (state.step ? 240 : 0) - (state.round - 1) * 80;
    case 'strike':
      return 250;
    case 'counter':
      return state.step + 1 < pattern(state).length ? 700 : 1150;
    case 'stagger':
      return 1000;
    case 'cover':
      return 1200;
    case 'break':
      return 4000;
    case 'down':
      return 650;
  }
}

export function tapsNeeded(state: Fight) {
  return state.youDown === 1 ? 5 : 8;
}

function nextSequence(state: Fight): Fight {
  return {
    ...state,
    phase: 'idle',
    sequence: (state.sequence + 1) % rounds[state.round - 1].length,
    step: 0,
    blocked: false,
    dodged: false,
  };
}

function knockdown(state: Fight): Fight {
  const youDown = state.youDown + Number(!state.you);
  const pulseDown = state.pulseDown + Number(!state.pulse);
  const tko = youDown === 3 || pulseDown === 3;
  return {
    ...state,
    youDown,
    pulseDown,
    count: 0,
    taps: 0,
    guard: null,
    dodge: null,
    pending: [],
    cover: null,
    combo: 0,
    phase: tko ? 'over' : 'down',
    result: tko ? { winner: state.you ? 'You' : 'Pulse', reason: 'TKO' } : null,
  };
}

function rise(state: Fight): Fight {
  return nextSequence({
    ...state,
    you: state.you || (state.youDown === 1 ? 45 : 30),
    pulse: state.pulse || 55,
    count: 0,
    taps: 0,
    last: null,
    bonusAt: null,
    reaction: null,
    punches: {},
    impact: '',
  });
}

function tick(state: Fight): Fight {
  if (!fighting(state)) return state;
  if (state.seconds > 1) return { ...state, seconds: state.seconds - 1 };
  const final = state.round === 3;
  const difference = state.youPoints - state.pulsePoints;
  return {
    ...state,
    phase: final ? 'over' : 'break',
    seconds: 0,
    guard: null,
    dodge: null,
    pending: [],
    last: null,
    bonusAt: null,
    reaction: null,
    punches: {},
    impact: '',
    cover: null,
    combo: 0,
    result: final
      ? { winner: difference > 0 ? 'You' : difference < 0 ? 'Pulse' : 'Draw', reason: 'Decision' }
      : null,
  };
}

function advance(state: Fight, time: number): Fight {
  switch (state.phase) {
    case 'ready':
    case 'over':
      return state;
    case 'break':
      return {
        ...nextSequence(state),
        round: state.round + 1,
        sequence: 0,
        seconds: roundSeconds,
        youDown: 0,
        pulseDown: 0,
        you: Math.min(100, state.you + 25),
        pulse: Math.min(100, state.pulse + 25),
      };
    case 'down': {
      const count = state.count + 1;
      if (count >= 10)
        return { ...state, count, phase: 'over', result: { winner: state.you ? 'You' : 'Pulse', reason: 'KO' } };
      if (!state.you && count >= 2 && state.taps >= tapsNeeded(state)) return rise(state);
      const finisher = state.last?.special || (state.last?.heavy && state.last.counter);
      if (!state.pulse && !finisher && count >= (state.pulseDown === 1 ? 5 : 8)) return rise(state);
      return { ...state, count };
    }
    case 'idle':
      return { ...state, phase: pattern(state).length > 1 ? 'retreat' : 'set', cover: null };
    case 'retreat':
      return { ...state, phase: 'set' };
    case 'set': {
      // Carry an evasive move made on the tell through contact. A swipe
      // from before the tell must visibly recenter before the punch starts.
      const dodge = state.dodge && time - state.dodge.time <= duration(state) + 100 ? state.dodge : null;
      return { ...state, phase: 'windup', cover: incoming(state).height, dodge };
    }
    case 'cover':
      return { ...state, phase: 'retreat', cover: null };
    case 'stagger':
      return nextSequence(state);
    case 'counter':
      if (state.step + 1 === pattern(state).length) return nextSequence(state);
      return { ...state, phase: 'set', step: state.step + 1, blocked: false, dodged: false, cover: null };
    case 'strike':
      return { ...state, phase: 'counter', dodge: null };
    case 'windup': {
      const { guard, dodge } = state;
      const attack = incoming(state);
      const blocked = matchesGuard(guard, attack);
      const dodged =
        !!dodge &&
        time - dodge.time <= duration(state) + 550 &&
        (dodge.direction === 'duck' ? attack.name !== 'Uppercut' : attack.name !== 'Hook');
      const damage = dodged ? 0 : blocked ? blockDamage : hitDamage;
      const strike: Fight = {
        ...state,
        phase: 'strike',
        cover: null,
        blocked,
        dodged,
        dodge: dodged ? dodge : null,
        you: Math.max(0, state.you - damage),
        pulsePoints: state.pulsePoints + Math.min(state.you, damage),
        power: Math.min(100, state.power + (dodged ? 40 : blocked ? 12 : 0)),
        pending: damage ? [] : state.pending,
        reaction:
          damage >= state.you
            ? { time, level: 4 }
            : !blocked && !dodged
              ? { time, level: attack.name === 'Jab' ? 1 : 2 }
              : state.reaction,
      };
      return strike.you ? strike : knockdown(strike);
    }
  }
}

function land(state: Fight, swing: Swing): Fight {
  if (!swing || swing !== state.pending[0]) return state;
  const { height, special, heavy, due } = swing;
  const counter = (state.phase === 'counter' || state.phase === 'strike') && (state.blocked || state.dodged);
  const missed = state.phase === 'retreat';
  const deflected =
    missed ||
    (!special && !counter && (state.phase === 'cover' || state.phase === 'set' || state.cover === height));
  const attack = incoming(state);
  const precision = state.phase === 'windup' && swing.hand === attack.hand && height === attack.opening;
  const base = special ? 30 : heavy ? 10 : 4;
  const bonus = counter ? (state.dodged ? 10 : 6) : precision ? 6 : 0;
  const damage = deflected ? 0 : base + bonus;
  const combo = deflected ? 0 : state.last && due - state.last.due < 1050 ? state.combo + 1 : 1;
  const interrupt = !deflected && (state.phase === 'windup' || special || counter);
  const flurry = !interrupt && combo >= 3;
  const hit: Fight = {
    ...state,
    phase: flurry ? 'cover' : interrupt ? 'stagger' : state.phase,
    last: { ...swing, deflected, counter, precision, missed },
    pending: state.pending.slice(1),
    combo,
    cover: deflected ? state.cover : interrupt || flurry ? null : height,
    bonusAt: precision ? due : state.bonusAt,
    reaction: deflected
      ? state.reaction
      : {
          time: due,
          level:
            damage >= state.pulse ? 4 : special || counter || precision || flurry ? 3 : heavy || combo > 1 ? 2 : 1,
        },
    blocked: false,
    dodged: false,
    pulse: Math.max(0, state.pulse - damage),
    youPoints: state.youPoints + Math.min(damage, state.pulse),
    power: Math.min(100, state.power + (damage && !special ? 10 : 0)),
    impact: deflected ? 'deflected' : special ? 'super' : 'hit',
  };
  return hit.pulse ? hit : knockdown(hit);
}

export function fight(state: Fight, action: Action): Fight {
  if (action.type === 'reset') return initialFight;
  if (action.type === 'recover') return { ...state, impact: '' };
  if (action.type === 'tick') return tick(state);
  if (action.type === 'advance') {
    const next = advance(state, action.time);
    if (next.phase === 'idle' && state.phase !== 'idle') return { ...next, pause: action.pause ?? 0 };
    return next;
  }
  if (action.type === 'rise') {
    if (state.phase !== 'down' || state.you) return state;
    const taps = Math.min(tapsNeeded(state), state.taps + 1);
    return taps === tapsNeeded(state) && state.count >= 2 ? rise(state) : { ...state, taps };
  }
  if (state.phase !== 'ready' && !fighting(state)) return state;
  if (action.type === 'land') return land(state, action.swing);
  if (action.type === 'center') return { ...state, dodge: null };
  if (action.type === 'guard') {
    if (!action.value && !state.guard) return state;
    if (action.value && matchesGuard(state.guard, action.value)) return state;
    return { ...state, guard: action.value, dodge: action.value ? null : state.dodge };
  }
  if (state.guard || (state.phase === 'strike' && !state.blocked && !state.dodged) || state.impact === 'super')
    return state;
  if (action.type === 'dodge') {
    if (state.phase === 'strike') return state;
    return { ...state, dodge: { direction: action.direction, time: action.time } };
  }
  const { hand, height, time, heavy } = action;
  const opposite = state.punches[hand === 'left' ? 'right' : 'left'];
  const special =
    state.power === 100 &&
    !opposite?.special &&
    opposite?.height === 'high' &&
    height === 'high' &&
    time - opposite.time <= 300;
  const previous = state.punches[hand];
  if (!special && previous && time - previous.time < (previous.heavy ? 720 : previous.special ? 560 : 350))
    return state;
  const due = time + contact[special ? 'super' : heavy ? 'heavy' : height];
  const swing = { hand, height, time, heavy, special, due };
  return {
    ...state,
    phase: state.phase === 'ready' ? 'idle' : state.phase,
    dodge: null,
    punches: special ? { left: swing, right: swing } : { ...state.punches, [hand]: swing },
    pending: special ? [swing] : [...state.pending, swing].sort((a, b) => a.due - b.due),
    power: special ? 0 : state.power,
  };
}
