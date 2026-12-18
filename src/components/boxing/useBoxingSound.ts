import { useCallback, useEffect, useRef, useState } from 'react';
import { createCrowd } from './crowd';
import type { Fight } from '../../domain/boxing';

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

  function hit(kind: 'guard' | 'punch' | 'heavy') {
    const when = context.currentTime;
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

  function chime(notes: number[]) {
    notes.forEach((frequency, i) => {
      const tone = context.createOscillator();
      const start = context.currentTime + i * 0.065;
      tone.frequency.value = frequency;
      tone.connect(envelope(start, 0.11, 0.008, 0.45));
      tone.start(start);
      tone.stop(start + 0.45);
    });
  }

  function bell() {
    // Three mallet strikes. Slightly detuned partials keep ringing together.
    const now = context.currentTime;
    for (const delay of [0, 0.23, 0.46]) {
      const start = now + delay;
      burst(start, 4000, 1700, 0.21, 0.001, 0.052);
      for (const [frequency, peak, decay] of [
        [805, 0.078, 2.1],
        [812, 0.046, 1.65],
        [1569, 0.082, 1.45],
        [2180, 0.054, 1.06],
        [3385, 0.045, 0.72],
        [4823, 0.034, 0.42],
      ]) {
        const tone = context.createOscillator();
        tone.frequency.value = frequency;
        tone.connect(envelope(start, peak, 0.002, decay));
        tone.start(start);
        tone.stop(start + decay);
      }
    }
  }

  return { context, swing, hit, chime, bell, crowd: createCrowd(context) };
}

export function useBoxingSound(
  active: boolean,
  { phase, last, blocked, dodged, punches, you, reaction, result }: Fight,
) {
  const [muted, setMuted] = useState(false);
  const audio = useRef<ReturnType<typeof createSound> | null>(null);
  const previousPhase = useRef(phase);
  const close = useCallback(() => {
    audio.current?.crowd.dispose();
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
      if (!audio.current) {
        audio.current = createSound();
        audio.current.crowd.playMatch(phase !== 'ready' && phase !== 'over');
      }
      const { context } = audio.current;
      if (context.state === 'suspended') void context.resume().catch(() => {});
    } catch {
      /* Audio output is optional. */
    }
  }

  useEffect(() => {
    audio.current?.crowd.playMatch(phase !== 'ready' && phase !== 'over');
    if ((previousPhase.current === 'walk' && phase === 'idle') || phase === 'break' || phase === 'over')
      audio.current?.bell();
    previousPhase.current = phase;
  }, [phase]);

  useEffect(() => {
    if (reaction) audio.current?.crowd.react(reaction.level);
  }, [reaction]);

  useEffect(() => {
    if (punches.left || punches.right) audio.current?.swing();
  }, [punches]);

  useEffect(() => {
    if (!last || last.missed) return;
    audio.current?.hit(
      last.deflected ? 'guard' : last.special || last.heavy || last.counter ? 'heavy' : 'punch',
    );
    if (last.precision) audio.current?.chime([880, 1109, 1319]);
  }, [last]);

  useEffect(() => {
    if (phase === 'strike' && !dodged) audio.current?.hit(blocked ? 'guard' : 'punch');
    if ((phase === 'down' || result?.reason === 'TKO') && !you) audio.current?.hit('heavy');
  }, [phase, blocked, dodged, you, result]);

  function toggleMuted() {
    if (muted) unlock(true);
    setMuted(!muted);
  }

  const swing = useCallback(() => audio.current?.swing(), []);
  return { muted, toggleMuted, unlock, close, swing };
}
