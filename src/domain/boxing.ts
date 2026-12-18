export type Hand = 'left' | 'right';
export type Height = 'high' | 'mid' | 'low';
type Stroke = { hand: Hand; x: number; y: number; used: boolean };

export class BoxingTouches {
  private strokes = new Map<number, Stroke>();

  get guarding() {
    return new Set(Array.from(this.strokes.values(), s => s.hand)).size < this.strokes.size;
  }

  start(id: number, hand: Hand, x: number, y: number) {
    this.strokes.set(id, { hand, x, y, used: false });
    // A guard consumes the contacts, even if one finger lifts before the others.
    if (this.guarding) this.strokes.forEach(s => { s.used = true; });
  }

  move(id: number, x: number, y: number, threshold: number) {
    const s = this.strokes.get(id);
    if (!s || s.used || this.guarding) return;
    const inward = (x - s.x) * (s.hand === 'left' ? 1 : -1);
    const dy = y - s.y;
    if (Math.max(Math.abs(dy), Math.abs(inward)) < threshold) return;
    s.used = true;
    const height: Height = Math.abs(dy) >= Math.abs(inward) ? dy < 0 ? 'high' : 'low' : 'mid';
    if (height !== 'mid' || inward > 0) return { hand: s.hand, height };
  }

  end(id: number) { this.strokes.delete(id); }
  clear() { this.strokes.clear(); }
}

export const phases = {
  ready: { duration: 0, next: 'idle' },
  idle: { duration: 1500, next: 'windup' },
  windup: { duration: 850, next: 'strike' },
  strike: { duration: 260, next: 'counter' },
  counter: { duration: 770, next: 'idle' },
} as const;

type Punch = { hand: Hand; height: Height; time: number };

export const initialFight = {
  phase: 'ready' as keyof typeof phases, you: 100, pulse: 100, power: 0,
  guard: false, blocked: false, last: null as null | (Punch & { special: boolean; deflected: boolean }),
  punches: {} as Partial<Record<Hand, Punch>>,
  impact: '' as '' | 'hit' | 'deflected' | 'super',
};

export type Fight = typeof initialFight;
export type Action = { type: 'advance' } | { type: 'recover' } | { type: 'reset' } | { type: 'guard'; value: boolean }
  | ({ type: 'punch' } & Punch);

export function fight(state: Fight, action: Action): Fight {
  if (action.type === 'reset') return initialFight;
  if (action.type === 'recover') return { ...state, impact: '' };
  if (!state.you || !state.pulse) return state;
  if (action.type === 'guard') return { ...state, guard: action.value };
  if (action.type === 'advance') {
    const phase = phases[state.phase].next;
    if (phase !== 'strike') return { ...state, phase };
    return { ...state, phase, blocked: state.guard, you: Math.max(0, state.you - (state.guard ? 0 : 16)),
      power: Math.min(100, state.power + (state.guard ? 30 : 0)) };
  }
  if (state.guard || state.phase === 'strike') return state;
  const { hand, height, time } = action;
  const { last } = state;
  const elapsed = last ? time - last.time : Infinity;
  const special = state.power === 100 && last?.hand !== hand && last?.height === 'high' && height === 'high' && elapsed <= 300;
  const previous = state.punches[hand];
  if (state.impact === 'super' || (!special && previous && time - previous.time < 350)) return state;
  const counter = state.phase === 'counter' && state.blocked;
  const deflected = !special && !counter && last?.height === height && elapsed < 1400;
  const damage = special ? 30 : deflected ? 0 : counter ? 12 : 5;
  return { ...state, phase: state.phase === 'ready' ? 'idle' : state.phase, last: { hand, height, time, special, deflected },
    punches: { ...state.punches, [hand]: action },
    pulse: Math.max(0, state.pulse - damage), power: special ? 0 : Math.min(100, state.power + (damage ? 10 : 0)),
    impact: special ? 'super' : deflected ? 'deflected' : 'hit' };
}
