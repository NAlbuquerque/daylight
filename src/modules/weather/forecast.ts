import { Cloud, CloudLightning, CloudRain, CloudSnow } from 'lucide-react';

export const weatherConditions = {
  sunny: { label: 'Sunny', Icon: null },
  cloudy: { label: 'Cloudy', Icon: Cloud },
  rain: { label: 'Rain', Icon: CloudRain },
  snow: { label: 'Snow', Icon: CloudSnow },
  storm: { label: 'Thunderstorms', Icon: CloudLightning },
} as const;

export type DailyForecast = { condition: keyof typeof weatherConditions; high: number; low?: number; date?: string };

export type WeatherAlert = {
  id: string;
  event: string;
  severity: 'Extreme' | 'Severe' | 'Moderate' | 'Minor' | 'Unknown';
  headline?: string;
  description?: string;
  instruction?: string;
  sender?: string;
  area?: string;
  urgency?: string;
  response?: string;
  sentAt?: number;
  onsetAt?: number;
  eventEndsAt?: number;
  // The bulletin can expire before the weather event starts.
  endsAt?: number;
};

export type HourlyWeather = {
  time: number;
  condition?: DailyForecast['condition'];
  night?: boolean;
  feelsLike?: number;
  humidity?: number;
  uvIndex?: number;
  gusts?: number;
  temperature?: number;
  precipitation?: number;
  wind?: number;
  snowfall?: number;
};

export type ForecastDay = DailyForecast & {
  date: string;
  hours: HourlyWeather[];
  sunrise?: number;
  sunset?: number;
  uvIndex?: number;
  probability?: number;
  amount?: number;
};

export type PrecipitationStep = { time: number; condition: DailyForecast['condition'] };

export type WeatherStation = {
  precipitationOutlook?: PrecipitationStep[];
  feelsLike?: number;
  humidity?: number;
  dewPoint?: number;
  pressure?: number;
  visibility?: number;
  wind?: number;
  direction?: number;
  gusts?: number;
  uvIndex?: number;
  sunrise?: number;
  sunset?: number;
  snowfall?: number;
  hourly: HourlyWeather[];
};

export type WeatherData = (
  | { status: 'ready'; condition: keyof typeof weatherConditions; current: number; high: number; low?: number; tomorrow?: DailyForecast; week?: readonly DailyForecast[]; outlook?: ForecastDay[]; forecastZone?: string; station?: WeatherStation; rainExpectedBy?: number }
  | { status: 'offline' | 'loading' }
) & {
  location?: string;
  alerts?: WeatherAlert[];
  alertsUnavailable?: boolean;
  forecastStale?: boolean;
};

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
