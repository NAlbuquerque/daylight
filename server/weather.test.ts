import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, it, vi } from 'vitest';
import { openWeatherRoute, readForecast, readWeatherLocation } from './weather.ts';

it('normalizes current conditions and seven daily forecasts in Celsius', () => {
  const firstDay = Date.parse('2026-12-31T00:00:00+10:00') / 1000;
  const daily = {
    time: Array.from({ length: 7 }, (_, index) => firstDay + index * 86_400),
    weather_code: [0, 61, 3, 71, 95, 1, 0],
    temperature_2m_max: [10, 11, 12, 13, 14, 15, 16],
    temperature_2m_min: [0, 1, 2, 3, 4, 5, 6],
  };
  const current = { temperature_2m: 4, weather_code: 2 };
  expect(readForecast({ current, daily, utc_offset_seconds: 36_000 })).toMatchObject({
    status: 'ready', current: 4, condition: 'cloudy', high: 10, low: 0,
    tomorrow: { date: '2027-01-01', condition: 'rain', high: 11, low: 1 },
    week: expect.arrayContaining([{ date: '2027-01-04', condition: 'storm', high: 14, low: 4 }]),
  });
  expect(readForecast({ current, daily: { ...daily, weather_code: [0] } })).toEqual({ status: 'offline' });
});

it('rejects missing or out-of-range forecast coordinates', () => {
  expect(readWeatherLocation({})).toBeNull();
  expect(readWeatherLocation({ HOMECALENDAR_WEATHER_LATITUDE: '91', HOMECALENDAR_WEATHER_LONGITUDE: '0' })).toBeNull();
  expect(readWeatherLocation({ HOMECALENDAR_WEATHER_LATITUDE: '0', HOMECALENDAR_WEATHER_LONGITUDE: '0' }))
    .toEqual({ latitude: 0, longitude: 0, label: '' });
});

it('keeps partial station readings and only the next 12 hours of forecast', () => {
  const time = 1796356800;
  const daily = {
    weather_code: Array(7).fill(0), temperature_2m_min: Array(7).fill(0), temperature_2m_max: Array(7).fill(4),
    sunrise: [time - 7200], sunset: [time + 25200], uv_index_max: [2], snowfall_sum: [5.4],
  };
  expect(readForecast({
    current: { time, temperature_2m: 2, weather_code: 3, wind_direction_10m: 280, relative_humidity_2m: 62 },
    daily,
    hourly: { time: [time - 3600, time, time + 3600, time + 46800], temperature_2m: [1, 2, null, 5], snowfall: [0, 0, 1.1, 0] },
  })).toMatchObject({
    status: 'ready', station: {
      sunrise: (time - 7200) * 1000, sunset: (time + 25200) * 1000, uvIndex: 2, snowfall: 5.4, direction: 280, humidity: 62,
      hourly: [{ time: time * 1000, temperature: 2, snowfall: 0 }, { time: (time + 3600) * 1000, temperature: undefined, snowfall: 1.1 }],
    },
  });
});

it('keeps the current condition and exposes rain in the next 15-minute forecast', () => {
  const time = 1796356800;
  const daily = {
    weather_code: Array(7).fill(61), temperature_2m_min: Array(7).fill(0), temperature_2m_max: Array(7).fill(4),
  };
  const current = { time, temperature_2m: 2, weather_code: 3 };
  const minutely_15 = { time: [time - 900, time, time + 900, time + 1800], weather_code: [61, 3, 51, 61] };

  expect(readForecast({ current, daily, minutely_15 })).toMatchObject({
    status: 'ready', condition: 'cloudy', rainExpectedBy: (time + 900) * 1000,
  });
  expect(readForecast({ current, daily, minutely_15: { ...minutely_15, weather_code: [61, 3, 3, 61] } }))
    .not.toHaveProperty('rainExpectedBy');
  expect(readForecast({ current: { ...current, weather_code: 61 }, daily, minutely_15 }))
    .not.toHaveProperty('rainExpectedBy');
});

it('retries an unavailable first forecast without repeating the alerts request', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const provider = vi.fn<typeof fetch>()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json({ features: [] }))
    .mockResolvedValueOnce(Response.json({
      current: { temperature_2m: 10, weather_code: 0 },
      daily: { weather_code: Array(7).fill(0), temperature_2m_min: Array(7).fill(0), temperature_2m_max: Array(7).fill(14) },
    }));
  const server = createServer(openWeatherRoute({
    HOMECALENDAR_WEATHER_LATITUDE: '40', HOMECALENDAR_WEATHER_LONGITUDE: '-74',
  }, provider)).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server has no address.');
    const read = async () => (await fetch(`http://127.0.0.1:${address.port}/api/weather`)).json();
    expect(await read()).toMatchObject({ status: 'offline' });
    vi.setSystemTime(Date.now() + 1000);
    expect(await read()).toMatchObject({ status: 'ready', current: 10 });
    await read();
    expect(provider).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
