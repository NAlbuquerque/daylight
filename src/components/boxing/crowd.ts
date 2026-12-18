import crowdUrl from './crowd.mp3';
import type { Reaction } from '../../domain/boxing';

// All offsets are seconds in the local recording (see licenses/boxing-crowd.txt).
const reactions = [
  { offset: 9, length: 1.15 },
  { offset: 10.25, length: 1.68 },
  { offset: 12, length: 1.52 },
];
const applause = { offset: 13.75, length: 5.19 };

export function createCrowd(context: AudioContext) {
  const controller = new AbortController();
  let buffer: AudioBuffer | undefined;
  let bed: AudioBufferSourceNode | undefined;
  let inMatch = false;
  let previous = -Infinity;
  let variation = 0;
  let queued: { level: Reaction['level']; at: number } | undefined;

  function playMatch(on: boolean) {
    inMatch = on;
    if (!on) {
      bed?.stop();
      bed = undefined;
    } else if (buffer && !bed) {
      bed = context.createBufferSource();
      bed.buffer = buffer;
      bed.loop = true;
      bed.loopStart = 0.5;
      bed.loopEnd = 8.5;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, context.currentTime);
      gain.gain.linearRampToValueAtTime(0.15, context.currentTime + 0.45);
      bed.connect(gain).connect(context.destination);
      bed.start(context.currentTime, 0.5);
    }
  }

  function play(clip: typeof applause, level: number, rate: number, delay: number, length = clip.length) {
    if (!buffer) return;
    const sound = context.createBufferSource();
    sound.buffer = buffer;
    sound.playbackRate.value = rate;
    const gain = context.createGain();
    const start = context.currentTime + delay;
    const end = start + length / rate;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.075);
    gain.gain.setValueAtTime(level, start + (end - start) * 0.47);
    gain.gain.linearRampToValueAtTime(0, end);
    sound.connect(gain).connect(context.destination);
    sound.start(start, clip.offset);
    sound.stop(end);
  }

  function react(level: Reaction['level']) {
    const now = context.currentTime;
    if (!buffer) {
      queued = { level, at: now };
      return;
    }
    // Leave space for the leather sound and avoid stacking voices on rapid jabs.
    if (level < 3 && now - previous < 0.38) return;
    previous = now;
    const clip = reactions[variation++ % reactions.length];
    play(
      clip,
      [0, 0.17, 0.27, 0.34, 0.39][level],
      0.91 + Math.random() * 0.16,
      0.055,
      level === 1 ? 0.68 : clip.length,
    );
    if (level >= 3) play(applause, level === 4 ? 0.44 : 0.29, 0.91, 0.24, level === 4 ? applause.length : 2.05);
  }

  void fetch(crowdUrl, { signal: controller.signal })
    .then((response) => {
      if (!response.ok) throw new Error('Crowd recording unavailable');
      return response.arrayBuffer();
    })
    .then((bytes) => context.decodeAudioData(bytes))
    .then((decoded) => {
      if (controller.signal.aborted) return;
      buffer = decoded;
      playMatch(inMatch);
      if (queued && context.currentTime - queued.at < 0.4) react(queued.level);
      queued = undefined;
    })
    .catch(() => {
      /* Synthetic punch effects still work if the recording is unavailable. */
    });

  return { playMatch, react, dispose: () => controller.abort() };
}
