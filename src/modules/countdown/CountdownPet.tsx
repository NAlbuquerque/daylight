import { Heart } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useClockTime } from '../../lib/useClockTime';
import { Button } from '../../ui/Controls';
import type { CountdownEventType } from './eventTypes';
import './countdown-pet.css';

const hats = {
  Birthday: 'party',
  Christmas: 'santa',
  'New Year’s': 'top',
  Halloween: 'witch',
  'Valentine’s Day': 'heart',
} satisfies Record<CountdownEventType, string>;

export function CountdownPet({ eventType, timeZone, sampleTime }: {
  eventType?: CountdownEventType;
  timeZone: string;
  sampleTime?: Date;
}) {
  const time = useClockTime(sampleTime);
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(time));
  const mood = hour >= 22 || hour < 7 ? 'sleeping' : hour === 21 ? 'sleepy' : 'awake';
  const hat = eventType ? hats[eventType] : undefined;
  const pet = useRef<HTMLSpanElement>(null);
  const jumpAnimation = useRef<Animation | null>(null);
  const [blinkMood, setBlinkMood] = useState<typeof mood>();

  useEffect(() => {
    if (mood === 'sleeping') return;
    let timer: number;
    function scheduleBlink() {
      timer = window.setTimeout(() => {
        setBlinkMood(mood);
        timer = window.setTimeout(() => {
          setBlinkMood(undefined);
          scheduleBlink();
        }, 125);
      }, 3000 + Math.random() * 5000);
    }
    scheduleBlink();
    return () => window.clearTimeout(timer);
  }, [mood]);

  useEffect(() => () => jumpAnimation.current?.cancel(), []);

  function jump() {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    jumpAnimation.current?.cancel();
    jumpAnimation.current = pet.current?.animate?.([
      { transform: 'translateY(0) scale(1)' },
      { transform: 'translateY(1px) scale(1.08, .88)', offset: 0.17 },
      { transform: 'translateY(-13px) scale(.94, 1.06)', offset: 0.52 },
      { transform: 'translateY(0) scale(1.04, .94)', offset: 0.83 },
      { transform: 'translateY(0) scale(1)' },
    ], { duration: 420, easing: 'cubic-bezier(.3,.65,.35,1)' }) ?? null;
  }

  return (
    <Button variant="quiet" className="countdown-pet-button" aria-label="Make the countdown pet jump" onClick={jump}>
      <span ref={pet} className="countdown-pet" data-hat={hat} data-mood={mood}
        data-blinking={blinkMood === mood} aria-hidden="true">
        <span className="countdown-pet-body"><i className="countdown-pet-smile" /></span>
        {hat === 'heart' ? <Heart className="countdown-pet-heart" fill="currentColor" strokeWidth={0} /> : null}
        {hat && hat !== 'heart' ? <i className="countdown-pet-hat"><i /></i> : null}
        {mood === 'sleeping' && <span className="countdown-pet-zzz"><span>z</span><span>z</span><span>Z</span></span>}
      </span>
    </Button>
  );
}
