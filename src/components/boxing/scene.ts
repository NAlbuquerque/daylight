import * as T from 'three';
import { duration, fallDuration, type Fight } from '../../domain/boxing';
import { arena } from './arena';
import { models } from './models';
import { animate } from './motion';

export function createRing(canvas: HTMLCanvasElement, read: () => Fight) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(44, 1, 0.05, 20);
  const ring = arena(scene);
  const rig = models(scene);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const scale = Math.min(devicePixelRatio, 900 / width, 1150 / height);
    renderer.setSize(Math.round(width * scale), Math.round(height * scale), false);
    camera.aspect = width / height;
    camera.fov = 2 * T.MathUtils.radToDeg(Math.atan(Math.max(0.429, 0.303 / camera.aspect)));
    camera.updateProjectionMatrix();
    schedule();
  });
  resize.observe(canvas);

  let previous = performance.now(),
    phaseStart = previous,
    phase = read().phase;
  const guard = { left: 0, right: 0 };
  const levels = { high: 1.59, mid: 1.34, low: 1.12 };
  let guardY = levels.mid;
  let frame = 0;
  const lean = new T.Vector2();
  const target = new T.Vector2();
  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function draw(now: number) {
    frame = 0;
    const state = read();
    if (phase !== state.phase) {
      if (phase !== 'down' || state.phase !== 'over') phaseStart = now;
      phase = state.phase;
    }
    const dt = Math.max(0, now - previous);
    const over = phase === 'over' || phase === 'down' || phase === 'break';
    const direction = motion.matches ? null : state.dodge?.direction;
    target.set(direction === 'left' ? -1 : direction === 'right' ? 1 : 0, direction === 'duck' ? 1 : 0);
    const side = state.guard?.hand;
    const nextY = state.guard ? levels[state.guard.height] : guardY;
    const moving =
      guard.left !== Number(side === 'left') ||
      guard.right !== Number(side === 'right') ||
      guardY !== nextY ||
      !lean.equals(target);
    const bonusAge = state.bonusAt !== null ? now - state.bonusAt : Infinity;
    const recent = bonusAge < 1050 || Object.values(state.punches).some((p) => now - p.time < 1000);
    const idle = phase === 'ready' || phase === 'idle';
    if (idle && !moving && !recent && dt < 1000 / 30 - 1 && !motion.matches && !over) {
      schedule();
      return;
    }
    previous = now;
    for (const hand of ['left', 'right'] as const) {
      guard[hand] = T.MathUtils.clamp(guard[hand] + ((side === hand ? 1 : -1) * dt) / 105, 0, 1);
    }
    guardY += T.MathUtils.clamp(nextY - guardY, -dt / 260, dt / 260);
    const pose = animate(rig, state, now, now - phaseStart, guard, guardY, motion.matches);
    // Follow the player's head and keep their hands in the same stance.
    // The opponent aims at the original position, so a miss passes the camera.
    lean.lerp(target, 1 - Math.exp(-dt / (direction ? 42 : 65)));
    if (lean.distanceToSquared(target) < 0.0001) lean.copy(target);
    const down = pose.playerFall;
    const x = lean.x * 0.51,
      y = -lean.y * 0.49 - down * 0.78;
    camera.position.set(x + pose.shake, 1.46 + y + pose.shake * 0.52, 3.15);
    camera.rotation.set(-0.104 - y * 0.24, x * 0.21, lean.x * 0.095 + pose.shake * 0.45 + down * 0.35, 'XYZ');
    for (const { node, forearm } of rig.hands) {
      node.position.x += x * 0.76;
      node.position.y += y * 0.83;
      forearm.position.x += x * 0.76;
      forearm.position.y += y * 0.83;
    }
    if (pose.opponentFall) {
      const amount = pose.opponentFall;
      camera.position.x += 1.45 * amount;
      camera.position.y += 1.1 * amount;
      camera.rotation.set(-0.104 - 0.4 * amount, 0.41 * amount, 0, 'YXZ');
    }
    for (const [i, { foot }] of rig.legs.entries()) {
      const { shade, glow } = ring.shadows[i];
      shade.position.set(foot.position.x, 0.004, foot.position.z);
      glow.position.set(foot.position.x, 0.003, foot.position.z + 0.44);
    }
    const flashing = ring.cameras(motion.matches ? null : state.reaction, now);
    ring.bonus(rig.head.position, bonusAge, motion.matches);
    ring.halo.position.copy(rig.head.position);
    ring.halo.position.z -= 0.27;
    ring.impact(motion.matches ? Infinity : pose.sinceHit, pose.target, !!state.last?.special);
    ring.flash.material.opacity = pose.flash * 0.68;
    renderer.render(scene, camera);
    if (
      flashing ||
      moving ||
      recent ||
      (!over && (!motion.matches || !idle)) ||
      (phase === 'break' && now - phaseStart <= duration(state)) ||
      ((!state.you || !state.pulse) && now - phaseStart <= fallDuration)
    )
      schedule();
  }
  motion.addEventListener('change', schedule);
  schedule();

  return {
    schedule,
    dispose() {
      resize.disconnect();
      motion.removeEventListener('change', schedule);
      cancelAnimationFrame(frame);
      const resources = new Set<T.BufferGeometry | T.Material>();
      scene.traverse((node) => {
        if (node instanceof T.Mesh || node instanceof T.Sprite || node instanceof T.Points) {
          resources.add(node.geometry);
          resources.add(node.material);
        }
      });
      resources.forEach((r) => r.dispose());
      ring.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
