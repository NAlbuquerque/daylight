import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { openActivity } from './activity.ts';

it('expires momentary events while keeping and deduplicating persistent events', () => {
  const database = new DatabaseSync(':memory:');
  vi.useFakeTimers();
  try {
    const activity = openActivity(database);
    const logger = activity.logger('agenda');
    logger.push('Calendar unavailable.', 'permanent', 'calendar');
    logger.push('Calendar unavailable.', 'permanent', 'calendar');
    logger.push('Refresh completed.', 'momentary');
    expect(activity.snapshot().events).toHaveLength(2);
    vi.advanceTimersByTime(60_001);
    expect(activity.snapshot().events).toMatchObject([{ lifetime: 'permanent', dismissedAt: null }]);
    logger.resolve('calendar');
    expect(activity.snapshot().events).toMatchObject([{ dismissedAt: expect.any(Number) }]);
    logger.push('Calendar unavailable.', 'permanent', 'calendar');
    expect(activity.snapshot().events).toMatchObject([{ dismissedAt: null }, { dismissedAt: expect.any(Number) }]);
  } finally {
    vi.useRealTimers();
    database.close();
  }
});
