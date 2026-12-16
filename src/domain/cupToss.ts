export type Point = { x: number; y: number };
export type Player = 'X' | 'O';
export const origin = { x: 300, y: 530 };
export const cups = Array.from({ length: 4 }, (_, row) =>
  Array.from({ length: 4 - row }, (_, column) => ({
    x: origin.x + (column - (3 - row) / 2) * 100,
    y: 100 + row * 80,
  })),
).flat();

const maxPull = 210;
export function aim(dx: number, dy: number) {
  const scale = Math.min(1, maxPull / Math.hypot(dx, dy));
  const x = dx * scale;
  const y = Math.max(0, dy * scale);
  const length = Math.hypot(x, y);
  const guideScale = 104 / Math.max(1, length);
  return {
    x, y,
    power: length / maxPull,
    guide: { x: origin.x - x * guideScale, y: origin.y - y * guideScale },
    ready: y >= 48,
    target: { x: origin.x - x * 2.4, y: origin.y - y * 2.4 },
  };
}

export function judgeToss(target: Point, cleared: number[]) {
  // Leave room for the ball inside the elliptical mouth of the cup.
  for (const [index, cup] of cups.entries()) {
    if (cleared.includes(index)) continue;
    const dx = target.x - cup.x;
    const dy = target.y - cup.y;
    if (Math.hypot(dx / 23, dy / 16) <= 1) return { hit: index, rim: false };
    if (Math.hypot(dx / 46, dy / 36) <= 1) return { hit: -1, rim: true };
  }
  return { hit: -1, rim: false };
}
