import { useCallback, useEffect, useRef, useState } from 'react';
import { contact, type Fight } from '../../domain/boxing';

// A short band of moving air and a separate leather transient over a low
// pitched thump. Generate the noise once per context, without audio files.
function createSound() {
  const context = new AudioContext();
  const noise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.4), context.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  function envelope(start: number, peak: number, attack: number, length: number) {
    const volume = context.createGain();
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(peak, start + attack);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + length);
    volume.connect(context.destination);
    return volume;
  }

  function burst(start: number, from: number, to: number, level: number, attack: number, length: number) {
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + length * 0.72);
    source.connect(filter).connect(envelope(start, level, attack, length));
    source.start(start, Math.random() * 0.08);
    source.stop(start + length);
  }

  function swing() {
    burst(context.currentTime, 2350, 310, 0.26, 0.069, 0.23);
  }

  function hit(kind: 'guard' | 'punch' | 'heavy', delay = 0) {
    const when = context.currentTime + delay;
    const block = kind === 'guard',
      heavy = kind === 'heavy';
    const length = heavy ? 0.31 : block ? 0.095 : 0.18;
    burst(when, block ? 720 : 3900, block ? 310 : 690, block ? 0.4 : 0.62, 0.002, 0.095);
    if (heavy) burst(when + 0.018, 1700, 185, 0.56, 0.004, 0.25);
    const body = context.createOscillator();
    body.frequency.setValueAtTime(block ? 245 : 165, when);
    body.frequency.exponentialRampToValueAtTime(heavy ? 39 : block ? 112 : 59, when + length * 0.57);
    body.connect(envelope(when, block ? 0.16 : heavy ? 0.55 : 0.38, 0.004, length));
    body.start(when);
    body.stop(when + length);
  }

  return { context, swing, hit };
}

export function useBoxingSound(active: boolean, { phase, last, blocked, dodged }: Fight) {
  const [muted, setMuted] = useState(false);
  const audio = useRef<ReturnType<typeof createSound> | null>(null);
  const close = useCallback(() => {
    void audio.current?.context.close().catch(() => {});
    audio.current = null;
  }, []);

  useEffect(() => {
    if (active && !muted) return close;
  }, [active, muted, close]);

  // Browsers require a user gesture to start audio, including after a pause.
  function unlock(enabling = false) {
    if (!active || (muted && !enabling) || !window.AudioContext) return;
    try {
      audio.current ??= createSound();
      const { context } = audio.current;
      if (context.state === 'suspended') void context.resume().catch(() => {});
    } catch {
      /* Audio output is optional. */
    }
  }

  useEffect(() => {
    const sound = audio.current;
    if (!last || !sound) return;
    sound.swing();
    const delay = Math.max(0, last.time + contact[last.special ? 'super' : last.height] - performance.now());
    sound.hit(last.deflected ? 'guard' : last.special || last.counter ? 'heavy' : 'punch', delay / 1000);
  }, [last]);

  useEffect(() => {
    if (phase === 'strike' && !dodged) audio.current?.hit(blocked ? 'guard' : 'punch');
  }, [phase, blocked, dodged]);

  function toggleMuted() {
    if (muted) unlock(true);
    setMuted(!muted);
  }

  const swing = useCallback(() => audio.current?.swing(), []);
  return { muted, toggleMuted, unlock, close, swing };
}
