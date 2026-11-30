export const defaultArrangeHoldMs = 650;

export function readArrangeHoldMs(value: unknown): number {
  const milliseconds = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof milliseconds === 'number' && Number.isSafeInteger(milliseconds)
    && milliseconds > 0 && milliseconds <= 2_147_483_647
    ? milliseconds : defaultArrangeHoldMs;
}
