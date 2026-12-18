import type { Dodge, Guard, Hand, Height } from './boxing';

type Zone = Hand | 'center';
type Stroke = {
  zone: Zone;
  x: number;
  y: number;
  dx: number;
  dy: number;
  hand: Hand;
  used: boolean;
};
type Gesture = { hand: Hand; height: Height; heavy: boolean } | { dodge: Dodge };

// Lock the zone at touchdown so a long hook or sway can cross the entire ring.
export class BoxingTouches {
  private strokes = new Map<number, Stroke>();

  private group(zone: Zone) {
    return [...this.strokes.values()].filter((s) => s.zone === zone);
  }

  get guard(): Guard | null {
    const group = this.group('center');
    const s = group[0];
    if (group.length !== 1 || s.used) return null;
    return { hand: s.hand, height: s.dy <= -1 ? 'high' : s.dy >= 1 ? 'low' : 'mid' };
  }

  start(id: number, x: number, y: number, width: number) {
    const zone = x < width / 3 ? 'left' : x > (width * 2) / 3 ? 'right' : 'center';
    const group = this.group(zone);
    if (group.length >= 2) return;
    const hand = x < width / 2 ? 'left' : 'right';
    this.strokes.set(id, { zone, hand, x, y, dx: 0, dy: 0, used: false });
    if (zone === 'center' && group.length) {
      // A lifted partner must never turn the remaining finger back into a block.
      group[0].used = true;
      this.strokes.get(id)!.used = true;
    }
  }

  move(id: number, x: number, y: number, width: number): Gesture | undefined {
    const s = this.strokes.get(id);
    if (!s) return;
    const threshold = Math.min(38, width * 0.055);
    s.dx = (x - s.x) / threshold;
    s.dy = (y - s.y) / threshold;
    s.hand = x < width / 2 ? 'left' : 'right';
    const group = this.group(s.zone);
    if (s.zone === 'center' && group.length < 2) return;
    if (s.zone !== 'center' && group.some((f) => f.used)) return;

    // Pointer events arrive separately. Wait for both fingers to start moving,
    // then use their average travel so the faster finger cannot fire twice.
    if (group.some((f) => Math.hypot(f.dx, f.dy) < 0.35)) return;
    const dx = (group[0].dx + (group[1]?.dx ?? group[0].dx)) / 2;
    const dy = (group[0].dy + (group[1]?.dy ?? group[0].dy)) / 2;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 1) return;
    if (s.zone === 'center') {
      const horizontal = Math.abs(dx) > Math.abs(dy);
      if (!horizontal && dy < 0) return;
      // Re-anchor after a move so a reversal works without lifting either finger.
      for (const finger of group) {
        finger.x += finger.dx * threshold;
        finger.y += finger.dy * threshold;
        finger.dx = finger.dy = 0;
      }
      return { dodge: horizontal ? (dx < 0 ? 'left' : 'right') : 'duck' };
    }
    for (const finger of group) finger.used = true;
    const height = Math.abs(dx) > Math.abs(dy) ? 'mid' : dy < 0 ? 'high' : 'low';
    return { hand: s.zone, height, heavy: group.length === 2 };
  }

  end(id: number) {
    const s = this.strokes.get(id);
    if (!s) return;
    this.strokes.delete(id);
    for (const partner of this.group(s.zone)) partner.used = true;
  }

  clear() {
    this.strokes.clear();
  }
}
