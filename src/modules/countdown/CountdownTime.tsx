import type { countdownReading } from './timing';

type Reading = Exclude<ReturnType<typeof countdownReading>, { unit: 'days' }>;

export function CountdownTime({ reading, format }: { reading: Reading; format: Intl.NumberFormat }) {
  const value = format.format(reading.value);
  if (reading.unit === 'seconds') {
    const label = reading.value === 1 ? 'second' : 'seconds';
    return <div className="countdown-days countdown-time" role="img" aria-label={`${value} ${label}`}>
      <strong>{value}</strong><span>{label}</span>
    </div>;
  }

  const hours = reading.unit === 'hours';
  const remainder = format.format(reading.remainder);
  const padded = reading.remainder < 10 ? `${format.format(0)}${remainder}` : remainder;
  const label = hours ? 'hr:min' : 'min:sec';
  const primaryUnit = hours ? 'hour' : 'minute';
  const secondaryUnit = hours ? 'minute' : 'second';
  const description = `${value} ${primaryUnit}${reading.value === 1 ? '' : 's'}, ${remainder} ${secondaryUnit}${reading.remainder === 1 ? '' : 's'}`;
  return <div className="countdown-days countdown-time" role="img" aria-label={description}>
    <strong>{value}:{padded}</strong><span>{label}</span>
  </div>;
}
