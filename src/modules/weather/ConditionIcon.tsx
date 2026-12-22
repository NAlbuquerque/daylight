import { Moon, Sun } from 'lucide-react';
import { weatherConditions, type HourlyWeather } from './forecast';
import './condition-icon.css';

export function ConditionIcon({ condition, night }: Pick<HourlyWeather, 'condition' | 'night'>) {
  if (!condition) return null;
  const Icon = weatherConditions[condition].Icon ?? (night ? Moon : Sun);
  return <Icon className="weather-symbol" data-kind={night && condition === 'sunny' ? 'night' : condition}
    role="img" aria-label={night && condition === 'sunny' ? 'Clear' : weatherConditions[condition].label} />;
}
