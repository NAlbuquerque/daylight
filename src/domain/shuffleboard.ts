export type Player = 'X' | 'O';
export type Puck = { player: Player; x: number; y: number; angle?: number; opacity?: number };
type MovingPuck = Puck & { vx: number; vy: number; angle: number; spin: number };

export const goal = 15;
export const launch = { x: 240, y: 680 };
export const radius = 24;
export const lines = [140, 250, 360];
export const foul = 500;
export const tickMs = 1000 / 120;
const maxPull = 170;
const slidingDeceleration = 520;

export function aim(dx: number, dy: number) {
  const factor = Math.min(1, maxPull / Math.hypot(dx, dy));
  const x = dx * factor;
  const y = Math.max(0, dy * factor);
  const length = Math.hypot(x, y);
  return { x, y, power: length / maxPull, ready: y >= 40 };
}

// Equal masses exchange their speed along the collision normal, losing a little energy.
function collide(a: MovingPuck, b: MovingPuck) {
  const distance = Math.hypot(a.x - b.x, a.y - b.y);
  if (!distance || distance >= radius * 2) return;
  const nx = (a.x - b.x) / distance;
  const ny = (a.y - b.y) / distance;
  const overlap = radius - distance / 2;
  a.x += nx * overlap;
  a.y += ny * overlap;
  b.x -= nx * overlap;
  b.y -= ny * overlap;
  const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (closing <= 0) return;
  const impulse = closing * .94;
  // Friction opposes slip at the contact point. For two equal solid discs
  // the translation and rotation together change slip by six times the impulse.
  const slip = (b.vy - a.vy) * nx - (b.vx - a.vx) * ny + radius * (a.spin + b.spin);
  const limit = .12 * impulse;
  const tangent = Math.max(-limit, Math.min(limit, slip / 6));
  const ix = nx * impulse - ny * tangent;
  const iy = ny * impulse + nx * tangent;
  a.vx += ix;
  a.vy += iy;
  b.vx -= ix;
  b.vy -= iy;
  a.spin -= 2 * tangent / radius;
  b.spin -= 2 * tangent / radius;
}

// Outgoing pucks remain visible but no longer collide or score.
function addExit(frames: Puck[][], end: Puck[], start: number, puck: MovingPuck, short: boolean) {
  const duration = short ? 420 : 300;
  const speed = Math.max(1, Math.hypot(puck.vx, puck.vy));
  for (let i = 0; i * tickMs < duration; i++) {
    const t = i * tickMs / duration;
    const progress = short ? Math.max(0, (t - .25) / .75) : t;
    const fade = progress * progress * (3 - 2 * progress);
    const travel = 22 * (1 - (1 - progress) ** 3);
    const frame = frames[start + i] ??= [...end];
    frame.push({
      player: puck.player,
      x: puck.x + travel * puck.vx / speed,
      y: puck.y + (short ? 16 * fade : travel * puck.vy / speed),
      angle: puck.angle + puck.spin * t * (1 - t / 2) * duration / 1000,
      opacity: 1 - fade,
    });
  }
}

// Fixed steps keep friction and collisions independent of the kiosk frame rate.
export function shoot(board: Puck[], player: Player, pull: ReturnType<typeof aim>) {
  let moving: MovingPuck[] = board.map((puck) => ({ ...puck, angle: puck.angle ?? 0, spin: 0, vx: 0, vy: 0 }));
  const exits: { puck: MovingPuck; start: number }[] = [];
  moving.push({ ...launch, player, angle: 0, spin: 0, vx: -pull.x * 6, vy: -pull.y * 6 });
  const frames: Puck[][] = [];
  const dt = tickMs / 1000;
  do {
    for (const puck of moving) {
      const nextSpin = Math.sign(puck.spin) * Math.max(0, Math.abs(puck.spin) - 10 * dt);
      puck.angle += (puck.spin + nextSpin) * dt / 2;
      puck.spin = nextSpin;
      const speed = Math.hypot(puck.vx, puck.vy);
      if (!speed) continue;
      const factor = Math.max(0, 1 - slidingDeceleration * dt / speed);
      puck.x += puck.vx * dt * (1 + factor) / 2;
      puck.y += puck.vy * dt * (1 + factor) / 2;
      puck.vx *= factor;
      puck.vy *= factor;
    }
    moving = moving.filter((puck) => {
      if (puck.x >= 16 && puck.x <= 464 && puck.y >= 16 && puck.y <= 884) return true;
      exits.push({ puck, start: frames.length });
      return false;
    });
    for (let i = 0; i < moving.length; i++) {
      for (let j = 0; j < i; j++) collide(moving[i], moving[j]);
    }
    frames.push(moving.map(({ player, x, y, angle }) => ({ player, x, y, angle })));
  } while (moving.some(({ vx, vy, spin }) => vx || vy || spin));

  const short = moving.filter(({ y }) => y + radius >= foul);
  const end = frames[frames.length - 1].filter(({ y }) => y + radius < foul);
  const stopped = frames.length;
  for (const { puck, start } of exits) addExit(frames, end, start, puck, false);
  for (const puck of short) addExit(frames, end, stopped, puck, true);
  frames.push(end);
  return { frames, short: short.length > 0, off: exits.length > 0 };
}

export function roundScore(board: Puck[]) {
  const scores = { X: 0, O: 0 };
  for (const puck of board) {
    if (board.some((other) => other.player !== puck.player && other.y <= puck.y)) continue;
    scores[puck.player] += lines.filter((line) => puck.y + radius < line).length;
  }
  return scores;
}
