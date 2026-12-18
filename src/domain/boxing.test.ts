import { expect, it } from 'vitest';
import {
  attacks,
  duration,
  fight,
  incoming,
  initialFight,
  pattern,
  roundSeconds,
  secondGuard,
  tired,
  type Fight,
  type Hand,
  type Height,
} from './boxing';
import { BoxingTouches } from './boxingTouches';

it('keeps the sides punch-only, including outward swipes and independent hands', () => {
  const touches = new BoxingTouches();
  touches.start(1, 100, 100, 600);
  touches.start(2, 500, 100, 600);
  expect(touches.guard).toBeNull();
  expect(touches.move(1, 110, 98, 600)).toBeUndefined();
  expect(touches.move(1, 30, 105, 600)).toEqual({ hand: 'left', height: 'mid', heavy: false });
  expect(touches.move(1, 280, 190, 600)).toBeUndefined();
  expect(touches.move(2, 498, 150, 600)).toEqual({ hand: 'right', height: 'low', heavy: false });
});

it.each([
  [-90, 0, 'mid'],
  [0, -90, 'high'],
  [0, 90, 'low'],
] as const)('fires just one heavy swipe at %i,%i', (dx, dy, height) => {
  const touches = new BoxingTouches();
  touches.start(1, 465, 100, 600);
  touches.start(2, 540, 120, 600);
  expect(touches.guard).toBeNull();
  expect(touches.move(1, 465 + dx, 100 + dy, 600)).toBeUndefined();
  expect(touches.move(2, 540 + dx, 120 + dy, 600)).toEqual({ hand: 'right', height, heavy: true });
  touches.end(2);
  expect(touches.move(1, 465, 320, 600)).toBeUndefined();
});

it('drags a single center guard across all six positions', () => {
  const touches = new BoxingTouches();
  touches.start(1, 285, 120, 600);
  for (const { hand, height } of attacks) {
    const y = { high: 60, mid: 120, low: 200 }[height];
    expect(touches.move(1, hand === 'left' ? 120 : 500, y, 600)).toBeUndefined();
    expect(touches.guard).toEqual({ hand, height });
  }
  touches.end(1);
  expect(touches.guard).toBeNull();
});

it('sways and ducks continuously with two center fingers without stray guards on release', () => {
  const touches = new BoxingTouches();
  touches.start(1, 265, 150, 600);
  touches.start(2, 345, 150, 600);
  expect(touches.guard).toBeNull();
  for (const [x, y, dodge] of [
    [100, 155, 'left'],
    [430, 150, 'right'],
    [433, 250, 'duck'],
  ] as const) {
    expect(touches.move(1, x, y, 600)).toBeUndefined();
    expect(touches.move(2, x + 80, y, 600)).toEqual({ dodge });
  }
  touches.end(1);
  expect(touches.guard).toBeNull();
  expect(touches.move(2, 300, 100, 600)).toBeUndefined();
  touches.clear();
  expect(touches.move(1, 0, 0, 600)).toBeUndefined();
});

const punch = (hand: Hand, height: Height, time: number, heavy = false) => ({
  type: 'punch' as const,
  hand,
  height,
  time,
  heavy,
});
const land = (state: Fight) => fight(state, { type: 'land', swing: state.pending[0] });
const step = (state: Fight, time = 0) => fight(state, { type: 'advance', time });
const tick = (state: Fight) => fight(state, { type: 'tick' });
const windup = (sequence = 0) => step({ ...initialFight, phase: 'set', sequence });
function count(state: Fight, beats: number) {
  for (let i = 0; i < beats; i++) state = step(state);
  return state;
}

const walk = fight(initialFight, { type: 'start' });
const playing = step(walk);

it('waits for a tap and keeps the round frozen through the walk-in', () => {
  expect(step(initialFight)).toBe(initialFight);
  expect(walk.phase).toBe('walk');
  expect(tick(walk)).toBe(walk);
  expect(fight(walk, punch('left', 'high', 0))).toBe(walk);
  expect(playing).toMatchObject({ phase: 'idle', seconds: roundSeconds });
});

it('commits damage at contact, with slower recovery and greater damage for a heavy punch', () => {
  const heavy = fight(playing, punch('left', 'high', 0, true));
  const both = fight(heavy, punch('right', 'low', 30));
  expect(both.pulse).toBe(100);
  expect(both.pending.map((s) => s.due)).toEqual([170, 285]);
  expect(land(both).pulse).toBe(96);
  const hit = land(land(both));
  expect(hit.pulse).toBe(86);
  expect(fight(hit, punch('left', 'mid', 500))).toBe(hit);
  expect(fight(hit, punch('right', 'mid', 500)).pending).toHaveLength(1);
  expect(fight(hit, punch('left', 'mid', 720)).pending).toHaveLength(1);
});

it('replaces simultaneous high punches with one Super and spends the meter once', () => {
  const first = fight({ ...playing, power: 100 }, punch('left', 'high', 0));
  const special = fight(first, punch('right', 'high', 45));
  expect(special.pending).toHaveLength(1);
  expect(fight(special, { type: 'land', swing: first.pending[0] })).toBe(special);
  expect(land(special)).toMatchObject({ pulse: 70, power: 0, impact: 'super' });
});

it('guards repeated heights, shells up after a flurry and steps out of reach', () => {
  const first = land(fight(playing, punch('left', 'high', 0)));
  expect(land(fight(first, punch('right', 'high', 300)))).toMatchObject({ pulse: 96, impact: 'deflected' });
  const second = land(fight(first, punch('right', 'low', 300)));
  const third = land(fight(second, punch('left', 'mid', 600)));
  expect(third).toMatchObject({ phase: 'cover', pulse: 88 });
  expect(land(fight(third, punch('right', 'high', 900))).pulse).toBe(88);
  const retreat = step(third);
  expect(land(fight(retreat, punch('right', 'high', 1900))).last?.missed).toBe(true);
  expect(step(retreat).phase).toBe('set');
});

it('blocks during setup, shifts the guard and rewards the precise opening with stars', () => {
  const set = step({ ...initialFight, phase: 'idle' });
  expect(set.phase).toBe('set');
  expect(land(fight(set, punch('left', 'high', 0))).pulse).toBe(100);
  const drawn = step(set);
  expect(land(fight(drawn, punch('left', 'mid', 500)))).toMatchObject({ phase: 'windup', pulse: 100 });
  expect(land(fight(drawn, punch('right', 'high', 500)))).toMatchObject({
    phase: 'stagger',
    pulse: 96,
    bonusAt: null,
  });
  const perfect = land(fight(drawn, punch('left', 'high', 500, true)));
  expect(perfect).toMatchObject({ phase: 'stagger', pulse: 84, bonusAt: 785, cover: null });
  expect(step(perfect)).toMatchObject({ phase: 'idle', sequence: 1, you: 100 });
});

it('cancels a late player punch when Pulse lands first', () => {
  const late = fight(windup(), punch('left', 'high', 1350, true));
  const strike = step(late, 1430);
  expect(strike).toMatchObject({ you: 90, pending: [] });
  expect(fight(strike, { type: 'land', swing: late.pending[0] })).toBe(strike);
});

it('telegraphs a combination before committing and skips the follow-up after a counter', () => {
  const retreat = step({ ...initialFight, phase: 'idle', sequence: 3 });
  expect(retreat.phase).toBe('retreat');
  expect(pattern(retreat)).toEqual([0, 1]);
  const first = step(step(retreat));
  const guarded = { ...first, guard: { hand: 'left', height: 'mid' } as const };
  const strike = step(guarded, 1450);
  expect(strike).toMatchObject({ blocked: true, you: 98, power: 0 });
  const back = step({ ...strike, guard: null });
  const counter = land(fight(back, punch('right', 'mid', 1850)));
  expect(counter).toMatchObject({ phase: 'stagger', pulse: 90 });
  expect(step(counter)).toMatchObject({ sequence: 4, step: 0 });
  const second = step(step(back));
  expect(incoming(second).name).toBe('Hook');
  expect(duration(second)).toBeLessThan(incoming(second).windup);
});

it.each([
  [0, 'left', true],
  [0, 'right', true],
  [1, 'duck', true],
  [1, 'left', false],
  [2, 'duck', false],
  [2, 'right', true],
] as const)(
  'resolves attack %i against %s even when the player moves early in the tell',
  (sequence, direction, dodged) => {
    const dodge = fight(windup(sequence), { type: 'dodge', direction, time: 100 });
    const strike = step(dodge, duration(dodge));
    expect(strike).toMatchObject({ dodged, you: dodged ? 100 : 90, power: 0 });
    expect(land(fight(step(strike), punch('right', 'mid', 2000))).pulse).toBe(dodged ? 86 : 96);
    expect(step(dodge, 3100).you).toBe(90);
  },
);

it('requires the matching side and height across every attack', () => {
  const seen = new Set();
  for (let sequence = 0; sequence < 6; sequence++) {
    for (const index of pattern({ ...initialFight, sequence }).keys()) {
      const state = { ...windup(sequence), step: index };
      const target = incoming(state);
      seen.add(target);
      for (const guard of attacks) expect(step({ ...state, guard }).you).toBe(guard === target ? 98 : 90);
    }
  }
  expect(seen.size).toBe(6);
});

it('freezes combat for the count and lets the player tap back up or lose by KO', () => {
  let down = step({ ...windup(), you: 9 });
  expect(down).toMatchObject({ phase: 'down', youDown: 1, pulsePoints: 9 });
  expect(tick(down)).toBe(down);
  expect(fight(down, punch('left', 'mid', 10))).toBe(down);
  expect(count(down, 10).result).toEqual({ winner: 'Pulse', reason: 'KO' });
  down = count(down, 3);
  for (let i = 0; i < 5; i++) down = fight(down, { type: 'rise' });
  expect(down.phase).toBe('rising');
  expect(tick(down)).toBe(down);
  expect(step(down)).toMatchObject({ phase: 'idle', you: 45, youDown: 1 });
});

it('gives Pulse a five or eight count, but a heavy counter or Super can put him away', () => {
  const low = { ...playing, pulse: 4 };
  const down = land(fight(low, punch('left', 'mid', 0)));
  expect(count(down, 4).phase).toBe('down');
  expect(count(down, 5).phase).toBe('rising');
  expect(count(down, 6)).toMatchObject({ phase: 'idle', pulse: 55, pulseDown: 1 });
  const twice = land(fight({ ...low, pulseDown: 1 }, punch('left', 'mid', 0)));
  expect(count(twice, 7).phase).toBe('down');
  expect(count(twice, 8).phase).toBe('rising');
  expect(count(twice, 9).phase).toBe('idle');
  const counter = land(fight({ ...low, phase: 'counter', dodged: true }, punch('right', 'low', 0, true)));
  const superHit = land(
    fight(fight({ ...low, power: 100 }, punch('left', 'high', 0)), punch('right', 'high', 20)),
  );
  for (const state of [counter, superHit]) {
    expect(count(state, 9).phase).toBe('down');
    expect(count(state, 10).result).toEqual({ winner: 'You', reason: 'KO' });
  }
});

it('stops the match immediately on the third knockdown in one round for either boxer', () => {
  const win = land(fight({ ...playing, pulseDown: 2, pulse: 2 }, punch('left', 'high', 0)));
  expect(win.result).toEqual({ winner: 'You', reason: 'TKO' });
  expect(step({ ...windup(), youDown: 2, you: 10 }).result).toEqual({ winner: 'Pulse', reason: 'TKO' });
  expect(step(win)).toBe(win);
  expect(fight(win, { type: 'reset' })).toEqual(initialFight);
});

it('rests between rounds, resets knockdowns and decides round three by total damage', () => {
  let state: Fight = {
    ...initialFight,
    phase: 'idle',
    you: 50,
    pulse: 90,
    youDown: 2,
    pulseDown: 1,
    youPoints: 75,
    pulsePoints: 80,
  };
  for (let round = 1; round <= 3; round++) {
    expect(state.round).toBe(round);
    for (let i = 0; i < roundSeconds; i++) state = tick(state);
    if (round === 3) break;
    expect(state.phase).toBe('break');
    expect(tick(state)).toBe(state);
    state = step(state);
    expect(state.phase).toBe('walk');
    state = step(state);
    expect(state).toMatchObject({
      phase: 'idle',
      seconds: roundSeconds,
      sequence: 0,
      youDown: 0,
      pulseDown: 0,
      you: round === 1 ? 75 : 100,
      pulse: 100,
    });
  }
  expect(state.result).toEqual({ winner: 'Pulse', reason: 'Decision' });
  for (const [youPoints, winner] of [
    [80, 'Draw'],
    [81, 'You'],
  ]) {
    expect(
      tick({
        ...initialFight,
        round: 3,
        phase: 'idle',
        seconds: 1,
        youPoints: Number(youPoints),
        pulsePoints: 80,
      }).result?.winner,
    ).toBe(winner);
  }
});

it('recenters a premature sway before the attack but carries a sway from the tell through contact', () => {
  const idle = { ...initialFight, phase: 'idle' as const };
  const early = fight(idle, { type: 'dodge', direction: 'left', time: 1300 });
  expect(step(step(early, 1800), 2220).dodge).toBeNull();
  const onCue = fight(step(idle, 1800), { type: 'dodge', direction: 'left', time: 1850 });
  expect(step(step(onCue, 2220), 3650).dodged).toBe(true);
});

it('reacts once per clean hit, with bigger crowd responses for power, openings and knockdowns', () => {
  const light = land(fight(playing, punch('left', 'low', 0)));
  expect(light.reaction).toEqual({ level: 1, time: 140 });
  expect(land(fight(light, punch('right', 'low', 400))).reaction).toBe(light.reaction);
  expect(land(fight({ ...light, phase: 'retreat' }, punch('right', 'high', 550))).reaction).toBe(
    light.reaction,
  );
  expect(land(fight(playing, punch('right', 'mid', 50, true))).reaction).toEqual({ level: 2, time: 335 });
  expect(land(fight(windup(), punch('left', 'high', 300))).reaction?.level).toBe(3);
  expect(land(fight({ ...playing, pulse: 4 }, punch('left', 'low', 300))).reaction?.level).toBe(4);
  expect(step({ ...windup(), you: 5 }, 1700).reaction).toEqual({ level: 4, time: 1700 });
  expect(step({ ...windup(), guard: attacks[0] }).reaction).toBeNull();
  expect(step(fight(windup(), { type: 'dodge', direction: 'left', time: 25 }), 1200).reaction).toBeNull();
});

it('catches alternating high and low shots, wears out the gloves and leaves mid open', () => {
  const first = land(fight(playing, punch('right', 'high', 0)));
  const second = land(fight(first, punch('left', 'low', 300)));
  expect(second.power).toBe(25);
  expect(secondGuard(second)).toBe('high');
  const third = land(fight(second, punch('left', 'high', 700)));
  expect(third).toMatchObject({ power: 12.5, pulse: 92, impact: 'deflected' });
  expect(tired(third)).toBe(false);
  const fourth = land(fight(third, punch('right', 'low', 950)));
  expect(fourth).toMatchObject({ power: 0, pulse: 92 });
  expect(tired(fourth)).toBe(true);
  expect(land(fight(fourth, punch('left', 'mid', 1150))).pulse).toBe(90);
  const rested = fight(fourth, { type: 'rest' });
  expect(tired(rested)).toBe(false);
  expect(land(fight(rested, punch('left', 'mid', 3000))).pulse).toBe(88);
  const dodge = fight({ ...windup(), fatigue: 2 }, { type: 'dodge', direction: 'left', time: 500 });
  expect(tired(step(dodge, 1400))).toBe(false);
});

it('protects the gold opening even when Pulse anticipates that height', () => {
  const state = { ...windup(), history: ['high', 'low'] as Height[] };
  expect(land(fight(state, punch('right', 'high', 500))).pulse).toBe(100);
  expect(land(fight(state, punch('left', 'high', 500)))).toMatchObject({ pulse: 90, bonusAt: 625 });
});

it('drains a full meter when blocked, preserves it on a miss and clears it at the bell', () => {
  const full = { ...playing, power: 100, cover: 'low' as const };
  expect(land(fight(full, punch('left', 'low', 0))).power).toBe(87.5);
  expect(land(fight({ ...full, phase: 'retreat' }, punch('left', 'low', 0))).power).toBe(100);
  expect(tick({ ...full, seconds: 1 }).power).toBe(0);
  expect(step({ ...windup(), power: 100, you: 10 }).power).toBe(0);
});

it('chains rapid punches after Super without triggering the usual shell or extending the window', () => {
  const start = fight({ ...playing, power: 100 }, punch('left', 'high', 0));
  let state = land(fight(start, punch('right', 'high', 25)));
  expect(state).toMatchObject({ phase: 'rush', power: 0, pulse: 70 });
  for (const time of [240, 615, 865, 1115]) {
    state = land(fight(state, punch('left', 'high', time)));
    expect(state.phase).toBe('rush');
  }
  expect(state).toMatchObject({ combo: 5, pulse: 54, power: 50 });
  const normal = step(state);
  expect(normal).toMatchObject({ phase: 'idle', combo: 0 });
  const high = land(fight(normal, punch('left', 'high', 2500)));
  expect(land(fight(high, punch('right', 'high', 2700))).impact).toBe('deflected');
});

it('moves to the next tell after an interrupted jab turns into a flurry', () => {
  const opening = land(fight(windup(), punch('left', 'high', 100)));
  const second = land(fight(opening, punch('right', 'mid', 500)));
  const shell = land(fight(second, punch('left', 'low', 900)));
  expect(shell.phase).toBe('cover');
  expect(incoming(count(shell, 3)).name).toBe('Hook');
});
