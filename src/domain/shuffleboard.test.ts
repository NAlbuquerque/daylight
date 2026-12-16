import { describe, expect, it } from 'vitest';
import { aim, roundScore, shoot, type Puck } from './shuffleboard';

function play(dx: number, dy: number, board: Puck[] = []) {
  const { frames } = shoot(board, 'X', aim(dx, dy));
  return frames[frames.length - 1];
}

describe('Shuffleboard', () => {
  it('requires enough pull to launch and limits the maximum speed', () => {
    expect(aim(0, 10).ready).toBe(false);
    expect(aim(0, -140).ready).toBe(false);
    expect(aim(0, 400)).toEqual(aim(0, 170));
    expect(aim(0, 120).ready).toBe(true);
  });

  it('reaches each scoring band and removes short shots and overshoots', () => {
    expect(play(0, 70)).toEqual([]);
    expect(play(0, 90)).toHaveLength(1);
    expect(roundScore(play(0, 90)).X).toBe(0);
    expect(roundScore(play(0, 105)).X).toBe(1);
    expect(roundScore(play(0, 118)).X).toBe(2);
    expect(roundScore(play(0, 132)).X).toBe(3);
    expect(play(0, 160)).toEqual([]);
    expect(play(90, 120)).toEqual([]);
    expect(play(-20, 126)[0].x).toBeGreaterThan(240);
  });

  it('transfers momentum on contact and can knock the leader off', () => {
    const leader: Puck = { player: 'O', x: 240, y: 100 };
    const pucks = play(0, 155, [leader]);
    expect(pucks).toHaveLength(1);
    expect(pucks[0].player).toBe('X');
    expect(pucks[0].y).toBeGreaterThan(leader.y);
    expect(leader.y).toBe(100);
  });

  it('spins both discs on glancing contact, reverses on the other side and preserves the final angle', () => {
    const hit = (x: number) => play(0, 125, [{ player: 'O', x, y: 330 }]);
    const left = hit(220);
    const right = hit(260);
    expect(left).toHaveLength(2);
    for (const [index, puck] of left.entries()) {
      expect(puck.angle).toBeLessThan(0);
      expect(right[index].angle).toBeCloseTo(-puck.angle!);
      expect(hit(240)[index].angle).toBe(0);
    }
    expect(play(0, 60, left)).toEqual(left);
  });

  it('fades short and off-table pucks before advancing to the empty board', () => {
    for (const power of [70, 170]) {
      const { frames, short, off } = shoot([], 'O', aim(0, power));
      expect(short).toBe(power === 70);
      expect(off).toBe(power === 170);
      const fading = frames.flat().filter((puck) => puck.opacity !== undefined);
      expect(fading.length).toBeGreaterThan(30);
      expect(fading[0].opacity).toBe(1);
      expect(fading[fading.length - 1].opacity).toBeLessThan(.01);
      expect(frames[frames.length - 1]).toEqual([]);
    }
  });

  it('scores only pucks ahead of the best rival and fully across a line', () => {
    const board: Puck[] = [
      { player: 'X', x: 120, y: 90 },
      { player: 'X', x: 240, y: 116 },
      { player: 'O', x: 300, y: 155 },
      { player: 'X', x: 120, y: 200 },
    ];
    expect(roundScore(board)).toEqual({ X: 5, O: 0 });
    expect(roundScore([...board, { player: 'O', x: 340, y: 90 }])).toEqual({ X: 0, O: 0 });
  });
});
