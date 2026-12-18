export const winningScores = [10, 15, 20, 25] as const;
const party = ['Cheers', 'Shield', 'Mystery', 'King', 'Mystery', 'Shield', 'Cheers'] as const;
const points = [2, 1, 1, 3, 1, 1, 2] as const;
export type PlinkoMode = 'Party' | 'Points';
type Pocket = typeof party[number] | typeof points[number] | 'Joker';

// Everyone gets the same board for one complete round.
const jokerPath = [2, 5, 0, 4, 1, 6];
export function pocketsForRound(mode: PlinkoMode, round: number): Pocket[] {
  const slots: Pocket[] = [...(mode === 'Party' ? party : points)];
  if (round >= 4) slots[jokerPath[(round - 4) % jokerPath.length]] = 'Joker';
  return slots;
}

export const radius = 24;
export const pegRadius = 11;
export const width = 700;
export const startY = 53;
// Recess the outer pegs on alternate rows so a disk can pass the rail.
const innerRow = Array.from({ length: 8 }, (_, i) => 65 + i * (width - 130) / 7);
const railRow = [0, ...innerRow.slice(1).map((x, i) => (x + innerRow[i]) / 2), width];
export const pegs = Array.from({ length: 11 }, (_, row) =>
  (row % 2 ? innerRow : railRow).map(x => ({ x, y: 130 + row * 68 }))).flat();

export function clampAim(x: number) {
  return Math.max(radius, Math.min(width - radius, x));
}

export type Score = { points: number; shield: boolean };

export function resolvePocket(score: Score, pocket: Pocket, roll: number) {
  let { shield } = score;
  let delta: number;
  let message: string;
  if (typeof pocket === 'number') {
    delta = pocket;
    message = '';
  } else if (pocket === 'Joker') {
    delta = roll < 1 / 3 ? -2 : roll < 2 / 3 ? 2 : 4;
    message = delta === 4 ? 'Jackpot!' : delta === 2 ? 'Lucky bounce!' : 'Bad luck!';
  } else if (pocket === 'Cheers') {
    delta = 1;
    message = 'Toast the group with any drink.';
  } else if (pocket === 'Shield') {
    delta = 1;
    message = shield ? 'Your shield stays active.' : 'You’re protected from one loss.';
    shield = true;
  } else if (pocket === 'King') {
    delta = 3;
    message = 'Make a house rule for the next round.';
  } else {
    delta = roll < 0.5 ? 2 : -1;
    message = delta > 0 ? 'Pick someone to lead a toast.' : 'Tell the group a funny story.';
  }
  if (delta < 0 && shield) {
    delta = 0;
    shield = false;
    message = 'Your shield blocked the loss.';
  }
  delta = Math.max(-score.points, delta) || 0;
  return { points: score.points + delta, shield, delta, message, pocket };
}

export const frameMs = 1000 / 60;
export type Frame = { x: number; y: number; angle: number; hit: number };

export const flickWindowMs = 90;
export type DragSample = { x: number; time: number };

// Average recent motion in board units so the same gesture works at any display size.
export function flickVelocity(samples: DragSample[], end: DragSample) {
  const start = samples.find(sample => end.time - sample.time <= flickWindowMs);
  if (!start || Math.abs(end.x - start.x) < 4) return 0;
  const speed = (end.x - start.x) * 1000 / Math.max(16, end.time - start.time);
  return Math.max(-240, Math.min(240, speed * 0.28));
}

export type Swing = { angle: number; spin: number };
export const rest: Swing = { angle: 0, spin: 0 };

// The grip pulls the top of the disk. Gravity brings it back under the finger.
export function swingPuck(swing: Swing, dx: number, elapsedMs: number): Swing {
  let { angle, spin } = swing;
  for (let left = Math.min(elapsedMs, 1000) / 1000; left > 0; left -= 1 / 240) {
    const dt = Math.min(left, 1 / 240);
    spin -= (190 * Math.sin(angle) + 8 * spin) * dt;
    angle += spin * dt;
    if (Math.abs(angle) > 1.1) {
      angle = Math.sign(angle) * 1.1;
      spin = 0;
    }
  }
  spin = Math.max(-13, Math.min(13, spin + dx * 0.18));
  return Math.abs(angle) < 0.002 && Math.abs(spin) < 0.025 ? rest : { angle, spin };
}

export function heldPuck(grip: number, swing: Swing) {
  const arm = radius * 0.75;
  return {
    x: clampAim(grip - arm * Math.sin(swing.angle)),
    y: startY - arm * (1 - Math.cos(swing.angle)),
    angle: swing.angle,
  };
}

// Simulate at 240 Hz so display refresh rate never changes the outcome.
export function drop(grip: number, velocity: number, swing = rest, restitution = 0.48) {
  const dt = 1 / 240;
  let { x, y, angle } = heldPuck(grip, swing);
  let vx = velocity, vy = 0, spin = swing.spin + vx / radius;
  const frames: Frame[] = [];
  let hit = -1;

  function bounce(nx: number, ny: number) {
    const normal = vx * nx + vy * ny;
    if (normal >= 0) return;
    // Tangential impulse at the contact point spins a solid disk (I = mr²/2).
    const slip = vy * nx - vx * ny - spin * radius;
    const friction = Math.sign(slip) * Math.min(Math.abs(slip) / 3, -normal * 0.3);
    vx += friction * ny - (1 + restitution) * normal * nx;
    vy -= friction * nx + (1 + restitution) * normal * ny;
    spin += 2 * friction / radius;
  }

  for (let step = 0; step < 240 * 8 && y < 885; step++) {
    vy += 1850 * dt;
    x += vx * dt;
    y += vy * dt;
    angle += spin * dt;
    if (x !== clampAim(x)) {
      x = clampAim(x);
      bounce(x === radius ? 1 : -1, 0);
    }
    for (const [i, peg] of pegs.entries()) {
      const dx = x - peg.x, dy = y - peg.y;
      const contact = radius + pegRadius;
      if (dx * dx + dy * dy >= contact * contact) continue;
      const distance = Math.hypot(dx, dy);
      x = peg.x + dx / distance * contact;
      y = peg.y + dy / distance * contact;
      bounce(dx / distance, dy / distance);
      if (Math.abs(vx) < 1) vx = dx < 0 ? -5 : 5;
      hit = i;
    }
    if (step % 4 === 0) {
      frames.push({ x, y, angle, hit });
      hit = -1;
    }
  }
  const slot = Math.floor(x / 100);
  // Settle into the pocket above its icon.
  for (let i = 1; i <= 12; i++) {
    const t = i / 12;
    frames.push({ x: x + (slot * 100 + 50 - x) * t, y: y + (925 - y) * t,
      angle: angle + spin * 0.1 * t * (2 - t), hit: -1 });
  }
  return { frames, slot };
}
