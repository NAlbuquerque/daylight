import * as T from 'three';
import type { Fight } from '../../domain/boxing';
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
  let guard = 0,
    frame = 0;
  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function draw(now: number) {
    frame = 0;
    const state = read();
    if (phase !== state.phase) {
      phase = state.phase;
      phaseStart = now;
    }
    const dt = Math.max(0, now - previous);
    const over = !state.you || !state.pulse;
    const moving = state.guard !== Boolean(guard) || (guard > 0 && guard < 1);
    const recent = state.last && now - state.last.time < 900;
    const idle = phase === 'ready' || phase === 'idle';
    if (idle && !moving && !recent && dt < 1000 / 30 - 1 && !motion.matches && !over) {
      schedule();
      return;
    }
    previous = now;
    guard = T.MathUtils.clamp(guard + ((state.guard ? 1 : -1) * dt) / 112, 0, 1);
    const pose = animate(rig, state, now, now - phaseStart, guard, motion.matches);
    camera.position.set(pose.shake, 1.46 + pose.shake * 0.52, 3.15);
    camera.rotation.set(-0.104, 0, pose.shake * 0.45);
    ring.halo.position.copy(rig.head.position);
    ring.halo.position.z -= 0.27;
    ring.impact(motion.matches ? Infinity : pose.sinceHit, pose.target, !!state.last?.special);
    ring.flash.material.opacity = pose.flash * 0.68;
    renderer.render(scene, camera);
    if (
      moving ||
      recent ||
      (!over && (!motion.matches || !idle)) ||
      (over && phase === 'strike' && now - phaseStart < 300)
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
      scene.traverse(node => {
        if (node instanceof T.Mesh || node instanceof T.Sprite || node instanceof T.Points) {
          resources.add(node.geometry);
          resources.add(node.material);
        }
      });
      resources.forEach(r => r.dispose());
      ring.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
