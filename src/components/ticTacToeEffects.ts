// A short, bright pluck for X and a lower, rounded chime for O.
export function playMark(context: AudioContext, mark: 'X' | 'O') {
  if (context.state === 'suspended') void context.resume().catch(() => {});
  const now = context.currentTime;
  const tone = context.createOscillator();
  const volume = context.createGain();
  const end = now + (mark === 'X' ? 0.16 : 0.28);
  tone.type = mark === 'X' ? 'triangle' : 'sine';
  tone.frequency.setValueAtTime(mark === 'X' ? 990 : 330, now);
  tone.frequency.exponentialRampToValueAtTime(mark === 'X' ? 660 : 440, now + 0.07);
  volume.gain.setValueAtTime(0, now);
  volume.gain.linearRampToValueAtTime(0.14, now + 0.008);
  volume.gain.exponentialRampToValueAtTime(0.0001, end);
  tone.connect(volume).connect(context.destination);
  tone.start(now);
  tone.stop(end);
}

export function celebrate(canvas: HTMLCanvasElement) {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (motion.matches) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const width = canvas.width = canvas.clientWidth;
  const height = canvas.height = canvas.clientHeight;
  const color = getComputedStyle(canvas).color;
  const size = Math.max(8, Math.min(width / 65, 20));
  const pieces = Array.from({ length: 320 }, (_, i) => ({
    left: i % 2 === 0,
    delay: Math.floor(i / 110) * 0.65 + Math.random() * 0.22,
    speed: 0.08 + Math.random() * 0.72,
    lift: 1.3 + Math.random() * 0.85,
    spin: 5 + Math.random() * 13,
    length: size * (0.65 + Math.random()),
    opacity: 0.55 + Math.random() * 0.45,
  }));
  const start = performance.now();
  let frame: number;
  function draw(context: CanvasRenderingContext2D, now: number) {
    context.clearRect(0, 0, width, height);
    const elapsed = (now - start) / 1000;
    if (elapsed > 4.1 || motion.matches) return;
    context.fillStyle = color;
    for (const piece of pieces) {
      const t = elapsed - piece.delay;
      if (t < 0) continue;
      // Launch from both edges, then let gravity and drag take over.
      const y = height * (0.84 - piece.lift * t + 0.95 * t * t);
      if (y > height + size || y < -size) continue;
      const distance = width * piece.speed * (1 - Math.exp(-1.6 * t));
      const angle = piece.spin * t;
      const x = (piece.left ? distance : width - distance) + size * Math.sin(angle);
      context.save();
      context.globalAlpha = piece.opacity;
      context.translate(x, y);
      context.rotate(angle);
      context.scale(1, Math.cos(angle * 0.7));
      context.fillRect(-piece.length / 2, -size / 4, piece.length, size / 2);
      context.restore();
    }
    frame = requestAnimationFrame((time) => draw(context, time));
  }
  frame = requestAnimationFrame((time) => draw(ctx, time));
  return () => cancelAnimationFrame(frame);
}
