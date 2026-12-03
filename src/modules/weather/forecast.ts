import { Cloud, CloudLightning, CloudRain, CloudSnow } from 'lucide-react';

export const weatherConditions = {
  sunny: { label: 'Sunny', Icon: null },
  cloudy: { label: 'Cloudy', Icon: Cloud },
  rain: { label: 'Rain', Icon: CloudRain },
  snow: { label: 'Snow', Icon: CloudSnow },
  storm: { label: 'Thunderstorms', Icon: CloudLightning },
} as const;

export type DailyForecast = { condition: keyof typeof weatherConditions; high: number; low?: number };

export type WeatherData =
  | { status: 'ready'; condition: keyof typeof weatherConditions; current: number; high: number; low?: number; tomorrow?: DailyForecast; week?: readonly DailyForecast[] }
  | { status: 'offline' };

export const sampleWeather: WeatherData = {
  status: 'ready', condition: 'sunny', current: 13, high: 16, low: 5,
  tomorrow: { condition: 'rain', high: 11, low: 4 },
  week: [
    { condition: 'sunny', high: 16, low: 5 },
    { condition: 'rain', high: 11, low: 4 },
    { condition: 'cloudy', high: 13, low: 5 },
    { condition: 'sunny', high: 15, low: 6 },
    { condition: 'rain', high: 12, low: 7 },
    { condition: 'cloudy', high: 10, low: 3 },
    { condition: 'sunny', high: 12, low: 2 },
  ],
};
