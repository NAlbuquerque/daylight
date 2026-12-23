const playbackRate = .9;
const passMs = 360;
const fadeMs = 440;

type Fleck = { x: number; y: number; color: string; born: number; drift: number; lift: number; radius: number };

// Sample the visible ink once, so erased marks and transparent paper produce no dust.
function sampleDust(source: HTMLCanvasElement, width: number, height: number, passes: number, grip: number) {
  const sample = document.createElement('canvas');
  const scale = Math.min(1, 320 / Math.max(width, height));
  sample.width = Math.max(1, Math.round(width * scale));
  sample.height = Math.max(1, Math.round(height * scale));
  const ctx = sample.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, sample.width, sample.height);
  const pixels = ctx.getImageData(0, 0, sample.width, sample.height).data;
  const dust: Fleck[] = [];
  let seen = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 12) continue;
    // Reservoir sampling keeps dense drawings bounded without favoring the top.
    const slot = seen < 800 ? seen : Math.floor(Math.random() * (seen + 1));
    seen++;
    if (slot >= 800) continue;
    const x = ((i / 4) % sample.width + .5) / sample.width;
    const y = (Math.floor(i / 4 / sample.width) + .5) / sample.height;
    const row = Math.floor(y * passes);
    const fraction = (grip + width * (row % 2 ? 1 - x : x)) / (width + 2 * grip);
    // Invert the sponge's cosine easing to release each fleck as it passes.
    const born = (row + Math.acos(1 - 2 * fraction) / Math.PI) * passMs;
    dust[slot] = {
      x: x * width, y: y * height, born,
      color: `rgb(${pixels[i]} ${pixels[i + 1]} ${pixels[i + 2]})`,
      drift: (row % 2 ? 1 : -1) * (8 + Math.random() * 42),
      lift: 6 + Math.random() * 20, radius: .7 + Math.random() * 1.4,
    };
  }
  return dust;
}

export function sweepBoard(source: HTMLCanvasElement, overlay: HTMLCanvasElement, done: () => void) {
  const scale = Math.min(1, 1100 / Math.max(source.width, source.height));
  const width = overlay.width = Math.max(1, Math.round(source.width * scale));
  const height = overlay.height = Math.max(1, Math.round(source.height * scale));
  const context = overlay.getContext('2d');
  if (!context) { done(); return; }
  const ctx = context;
  const passes = height > width ? 4 : 3;
  const band = height / passes;
  const paper = getComputedStyle(source.parentElement!).backgroundColor;
  const grip = Math.min(52, width * .09, band * .44);
  const dust = sampleDust(source, width, height, passes, grip);
  let start: number | undefined;
  let frame: number;
  function draw(now: number) {
    start ??= now;
    const elapsed = (now - start) * playbackRate;
    const row = Math.floor(elapsed / passMs);
    if (elapsed >= passes * passMs + fadeMs) { done(); return; }
    const progress = .5 - .5 * Math.cos(Math.PI * (elapsed / passMs - row));
    // Turn just past the edge so the sponge never jumps between rows in view.
    const x = (width + 2 * grip) * (row % 2 ? 1 - progress : progress) - grip;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, width, Math.ceil(row * band));
    if (row < passes) ctx.fillRect(x, Math.floor(row * band), row % 2 ? width - x : -x, Math.ceil(band) + 1);
    for (const particle of dust) {
      const age = (elapsed - particle.born) / fadeMs;
      if (age < 0 || age >= 1) continue;
      ctx.globalAlpha = 1 - age * age;
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x + particle.drift * age, particle.y - particle.lift * age + 60 * age * age,
        particle.radius * (1 - age * .6), 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (row < passes) {
      ctx.save();
      ctx.translate(x, (row + .5) * band);
      ctx.rotate((row % 2 ? -1 : 1) * .06);
      for (const [offset, color] of [[0, '#16887f'], [-grip * .16, '#ffcd55'], [-grip * .26, '#ffe598']] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(-grip / 2, -band / 2 + offset, grip, band + grip * .2, grip * .28);
        ctx.fill();
      }
      ctx.restore();
    }
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(frame);
}
