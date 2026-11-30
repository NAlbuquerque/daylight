import { Heart } from 'lucide-react';
import type { CountdownEventType } from './eventTypes';
import './countdown-pet.css';

const hats = {
  Birthday: 'party',
  Christmas: 'santa',
  'New Year’s': 'top',
  Halloween: 'witch',
  'Valentine’s Day': 'heart',
} satisfies Record<CountdownEventType, string>;

export function CountdownPet({ eventType }: { eventType?: CountdownEventType }) {
  const hat = eventType ? hats[eventType] : undefined;
  return (
    <div className="countdown-pet" data-hat={hat} aria-hidden="true">
      <div className="countdown-pet-body"><i className="countdown-pet-smile" /></div>
      {hat === 'heart' ? <Heart className="countdown-pet-heart" fill="currentColor" strokeWidth={0} /> : null}
      {hat && hat !== 'heart' ? <i className="countdown-pet-hat"><i /></i> : null}
    </div>
  );
}
