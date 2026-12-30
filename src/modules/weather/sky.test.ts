import { expect, it } from 'vitest';
import type { WeatherData } from './forecast';
import { skyAt } from './sky';

const forecast: WeatherData = {
  status: 'ready', condition: 'rain', current: 12, high: 15,
  station: { sunrise: Date.parse('2026-12-06T08:00Z'), sunset: Date.parse('2026-12-06T17:00Z'), hourly: [] },
  outlook: [{
    date: '2026-12-07', condition: 'snow', high: 2, hours: [],
    sunrise: Date.parse('2026-12-07T07:00Z'), sunset: Date.parse('2026-12-07T17:00Z'),
  }],
};

it('follows the forecast day and crosses midnight toward the next sunrise', () => {
  const at = (time: string) => skyAt(new Date(time), 'America/New_York', forecast);
  expect(at('2026-12-06T08:00Z')).toEqual({ progress: 0 });
  expect(at('2026-12-06T12:30Z')).toEqual({ progress: 0.5 });
  expect(at('2026-12-06T17:00Z')).toMatchObject({ progress: 0, moon: expect.anything() });
  expect(at('2026-12-07T00:00Z')).toMatchObject({ progress: 0.5, moon: expect.anything() });
  expect(at('2026-12-07T07:00Z')).toEqual({ progress: 0 });
});

it('estimates the missing sunset before the first forecast day', () => {
  expect(skyAt(new Date('2026-12-06T00:30Z'), 'UTC', forecast).progress).toBe(0.5);
});

it('uses wall time without solar data and calculates illumination for the given instant', () => {
  const midnight = new Date('2026-12-24T05:00Z');
  const sky = skyAt(midnight, 'America/New_York', { status: 'offline' });
  expect(sky.progress).toBe(0.5);
  expect(sky.moon?.fraction).toBeGreaterThan(0.98);
  expect(skyAt(midnight, 'Asia/Bangkok', { status: 'offline' })).toEqual({ progress: 0.5 });
});
