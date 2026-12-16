import type { BoardProtection } from '../domain/screenSaver';

// All rotation intervals divide the 30 minutes between photo breaks.
export function boardPhase(turn: number, protection: BoardProtection, count: number, hasPhotos: boolean) {
  const rotate = protection.rotate && count > 1;
  const breaks = protection.photoBreaks && hasPhotos;
  const minutes = rotate ? protection.intervalMinutes : 30;
  const cycle = 30 / minutes + 1;
  const photos = breaks && turn % cycle === cycle - 1;
  const boardTurn = breaks ? turn - Math.floor(turn / cycle) : turn;
  return {
    photos,
    offset: rotate ? boardTurn % count : 0,
    duration: photos ? 5 : rotate || breaks ? minutes : 0,
  };
}

export function shiftBoard(previous: { x: number; y: number }, random: number) {
  // Keep each step between 8 and 16 pixels, including diagonal steps.
  const positions = [];
  for (let x = -8; x <= 8; x++) {
    for (let y = -8; y <= 8; y++) {
      const distance = Math.hypot(x - previous.x, y - previous.y);
      if (y !== previous.y && distance >= 8 && distance <= 16) positions.push({ x, y });
    }
  }
  return positions[Math.floor(random * positions.length)];
}
