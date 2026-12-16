import { useCallback, useEffect, useRef, useState } from 'react';
import { celebrate, playMark } from './ticTacToeEffects';

export function useGameEffects(active: boolean) {
  const audio = useRef<AudioContext | null>(null);
  const [muted, setMuted] = useState(false);
  const confetti = useRef<HTMLCanvasElement>(null);
  const [celebrating, setCelebrating] = useState(false);

  useEffect(() => {
    if (!active || muted) return;
    return () => {
      void audio.current?.close();
      audio.current = null;
    };
  }, [active, muted]);

  useEffect(() => {
    if (!celebrating) return;
    if (!active || !confetti.current) {
      setCelebrating(false);
      return;
    }
    const cancel = celebrate(confetti.current);
    const timeout = window.setTimeout(() => setCelebrating(false), 4200);
    return () => {
      window.clearTimeout(timeout);
      cancel?.();
    };
  }, [active, celebrating]);

  const sound = useCallback((turn: 'X' | 'O') => {
    if (muted || !window.AudioContext) return;
    try {
      audio.current ??= new AudioContext();
      playMark(audio.current, turn);
    } catch { /* The game still works without audio output. */ }
  }, [muted]);

  return { muted, setMuted, celebrating, setCelebrating, confetti, sound };
}
