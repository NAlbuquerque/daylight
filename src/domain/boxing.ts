export type Hand = 'left' | 'right';
export type Height = 'high' | 'mid' | 'low';
export type Guard = { hand: Hand; height: Height };
export const hitDamage = 16;
export const blockDamage = 3;
export type Dodge = Hand | 'duck';
export const contact = { high: 125, mid: 145, low: 140, super: 210 };
type Stroke = { hand: Hand; center: boolean; dy: number; x: number; y: number; used: boolean };

export class BoxingTouches {
  private strokes = new Map<number, Stroke>();

  get guard(): Guard | null {
    const strokes = [...this.strokes.values()];
    for (const hand of ['left', 'right'] as const) {
      const pair = strokes.filter(s => s.hand === hand);
      if (pair.length < 2) continue;
      // Measure travel from where the two fingers met, in swipe thresholds.
      const dy = (pair[0].dy + pair[1].dy) / 2;
      return { hand, height: dy <= -1 ? 'high' : dy >= 1 ? 'low' : 'mid' };
    }
    return null;
  }

  start(id: number, hand: Hand, x: number, y: number, center = false) {
    this.strokes.set(id, { hand, x, y, center, dy: 0, used: false });
    // A guard consumes the contacts, even if one finger lifts before the others.
    if (this.guard)
      this.strokes.forEach(s => {
        s.used = true;
      });
  }

  move(
    id: number,
    x: number,
    y: number,
    threshold: number,
  ): { hand: Hand; height: Height } | { dodge: Dodge } | undefined {
    const s = this.strokes.get(id);
    if (!s) return;
    if (s.used) {
      s.dy = (y - s.y) / threshold;
      return;
    }
    const inward = (x - s.x) * (s.hand === 'left' ? 1 : -1);
    const dy = y - s.y;
    if (Math.max(Math.abs(dy), Math.abs(inward)) < threshold) return;
    s.used = true;
    const height: Height = Math.abs(dy) >= Math.abs(inward) ? (dy < 0 ? 'high' : 'low') : 'mid';
    if (height === 'low' && s.center) return { dodge: 'duck' };
    if (height === 'mid' && (s.center || inward < 0)) return { dodge: x < s.x ? 'left' : 'right' };
    return { hand: s.hand, height };
  }

  end(id: number) {
    this.strokes.delete(id);
  }
  clear() {
    this.strokes.clear();
  }
}

// Each attack has a different rhythm. The windup, glove motion and swing
// sound all use the same clock.
// Hands are named from the player's point of view.
export const attacks = [
  { name: 'Jab', hand: 'left', height: 'mid', wait: 1250, windup: 920 },
  { name: 'Hook', hand: 'right', height: 'high', wait: 610, windup: 990 },
  { name: 'Uppercut', hand: 'left', height: 'low', wait: 880, windup: 930 },
  { name: 'Jab', hand: 'right', height: 'mid', wait: 430, windup: 820 },
  { name: 'Hook', hand: 'left', height: 'high', wait: 680, windup: 890 },
  { name: 'Uppercut', hand: 'right', height: 'low', wait: 540, windup: 850 },
] as const;

export function matchesGuard(guard: Guard | null, attack: Guard) {
  return guard?.hand === attack.hand && guard.height === attack.height;
}

export const dodgeWindow = 580;
type Phase = 'ready' | 'idle' | 'windup' | 'strike' | 'counter' | 'stagger';
type Punch = { hand: Hand; height: Height; time: number };

export const initialFight = {
  phase: 'ready' as Phase,
  you: 100,
  pulse: 100,
  power: 0,
  attack: 0,
  guard: null as Guard | null,
  blocked: false,
  dodged: false,
  dodge: null as null | { direction: Dodge; time: number },
  last: null as null | (Punch & { special: boolean; deflected: boolean; counter: boolean }),
  punches: {} as Partial<Record<Hand, Punch>>,
  combo: 0,
  coverUntil: 0,
  impact: '' as '' | 'hit' | 'deflected' | 'super',
};

export type Fight = typeof initialFight;
export type Action =
  | { type: 'advance'; time: number }
  | { type: 'recover' }
  | { type: 'reset' }
  | { type: 'guard'; value: Guard | null }
  | { type: 'dodge'; direction: Dodge; time: number }
  | { type: 'center' }
  | ({ type: 'punch' } & Punch);

export function duration({ phase, attack }: Fight) {
  switch (phase) {
    case 'ready':
      return 0;
    case 'idle':
      return attacks[attack].wait;
    case 'windup':
      return attacks[attack].windup;
    case 'strike':
      return 260;
    case 'counter':
      return 660;
    case 'stagger':
      return 720;
  }
}

function advance(state: Fight, time: number): Fight {
  switch (state.phase) {
    case 'ready':
      return state;
    case 'idle':
      return { ...state, phase: 'windup' };
    case 'stagger':
    case 'counter':
      return {
        ...state,
        phase: state.phase === 'stagger' ? 'windup' : 'idle',
        attack: (state.attack + 1) % attacks.length,
        blocked: false,
        dodged: false,
      };
    case 'strike':
      return { ...state, phase: 'counter', dodge: null };
    case 'windup': {
      const { guard, dodge } = state;
      const attack = attacks[state.attack];
      const blocked = matchesGuard(guard, attack);
      const dodged =
        !!dodge &&
        time - dodge.time <= dodgeWindow &&
        (dodge.direction === 'duck' ? attack.name !== 'Uppercut' : attack.name !== 'Hook');
      return {
        ...state,
        phase: 'strike',
        blocked,
        dodged,
        dodge: dodged ? dodge : null,
        you: Math.max(0, state.you - (dodged ? 0 : blocked ? blockDamage : hitDamage)),
        power: Math.min(100, state.power + (dodged ? 40 : blocked ? 12 : 0)),
      };
    }
  }
}

export function fight(state: Fight, action: Action): Fight {
  if (action.type === 'reset') return initialFight;
  if (action.type === 'recover') return { ...state, impact: '' };
  if (action.type === 'center') return { ...state, dodge: null };
  if (!state.you || !state.pulse) return state;
  if (action.type === 'guard') {
    if (!action.value && !state.guard) return state;
    if (action.value && matchesGuard(state.guard, action.value)) return state;
    return { ...state, guard: action.value, dodge: action.value ? null : state.dodge };
  }
  if (action.type === 'advance') return advance(state, action.time);
  if (state.guard || state.phase === 'strike' || state.impact === 'super') return state;
  if (action.type === 'dodge') {
    if (state.dodge) return state;
    return { ...state, dodge: { direction: action.direction, time: action.time } };
  }

  const { hand, height, time } = action;
  const { last } = state;
  const elapsed = last ? time - last.time : Infinity;
  const special =
    state.power === 100 && last?.hand !== hand && last?.height === 'high' && height === 'high' && elapsed <= 300;
  const previous = state.punches[hand];
  if (!special && previous && time - previous.time < 350) return state;
  const counter = state.phase === 'counter' && (state.blocked || state.dodged);
  const deflected = !special && !counter && (time < state.coverUntil || (last?.height === height && elapsed < 1400));
  const damage = special ? 30 : deflected ? 0 : counter ? (state.dodged ? 12 : 8) : 5;
  const combo = deflected ? 0 : elapsed < 800 ? state.combo + 1 : 1;
  // Break Pulse's attack, then give him a chance to cover after a flurry.
  const interrupt = !deflected && (state.phase === 'windup' || special);
  const phase = interrupt ? 'stagger' : state.phase === 'ready' || counter ? 'idle' : state.phase;
  return {
    ...state,
    phase,
    attack: counter && !interrupt ? (state.attack + 1) % attacks.length : state.attack,
    last: { hand, height, time, special, deflected, counter },
    dodge: null,
    blocked: false,
    dodged: false,
    combo,
    coverUntil: combo >= 3 ? time + 1050 : state.coverUntil,
    punches: { ...state.punches, [hand]: action },
    pulse: Math.max(0, state.pulse - damage),
    power: special ? 0 : Math.min(100, state.power + (damage ? 10 : 0)),
    impact: special ? 'super' : deflected ? 'deflected' : 'hit',
  };
}
