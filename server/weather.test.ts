import { expect, it } from 'vitest';
import { readForecast, readWeatherLocation } from './weather.ts';

it('normalizes current conditions and seven daily forecasts in Celsius', () => {
  const daily = {
    weather_code: [0, 61, 3, 71, 95, 1, 0],
    temperature_2m_max: [10, 11, 12, 13, 14, 15, 16],
    temperature_2m_min: [0, 1, 2, 3, 4, 5, 6],
  };
  const current = { temperature_2m: 4, weather_code: 2 };
  expect(readForecast({ current, daily })).toMatchObject({
    status: 'ready', current: 4, condition: 'cloudy', high: 10, low: 0,
    tomorrow: { condition: 'rain', high: 11, low: 1 },
    week: expect.arrayContaining([{ condition: 'storm', high: 14, low: 4 }]),
  });
  expect(readForecast({ current, daily: { ...daily, weather_code: [0] } })).toEqual({ status: 'offline' });
});

it('rejects missing or out-of-range forecast coordinates', () => {
  expect(readWeatherLocation({})).toBeNull();
  expect(readWeatherLocation({ HOMECALENDAR_WEATHER_LATITUDE: '91', HOMECALENDAR_WEATHER_LONGITUDE: '0' })).toBeNull();
  expect(readWeatherLocation({ HOMECALENDAR_WEATHER_LATITUDE: '0', HOMECALENDAR_WEATHER_LONGITUDE: '0' }))
    .toEqual({ latitude: 0, longitude: 0, label: '' });
});
