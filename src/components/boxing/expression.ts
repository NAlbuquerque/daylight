import type { Fight } from '../../domain/boxing';

export function reactionDuration(last: Fight['last']) {
  if (!last || last.deflected) return 180;
  return last.heavy || last.special ? 480 : 355;
}

// Dimensions in head-local units. Bend raises both corners, tilt raises one.
export function expression(state: Fight, age: number, breath: number) {
  const { phase, last } = state;
  if (last && !last.deflected && age < reactionDuration(last)) {
    if (last.height !== 'high') return { width: 0.048, gap: 0.055, bend: 0, tilt: 0 };
    return { width: 0.082, gap: 0.019, bend: -0.03, tilt: last.hand === 'left' ? 0.029 : -0.029 };
  }
  if (!state.pulse) return { width: 0.062, gap: 0.031, bend: -0.022, tilt: -0.018 };
  if (!state.you || state.result?.winner === 'Pulse' || phase === 'retreat')
    return { width: 0.112, gap: 0.016, bend: 0.052, tilt: 0.009 };
  if (phase === 'stagger' || phase === 'rush' || (phase === 'counter' && state.dodged))
    return { width: 0.062, gap: 0.014, bend: -0.018, tilt: -0.012, wobble: 0.012 };
  if (phase === 'strike') return { width: 0.039, gap: 0.025, bend: 0, tilt: 0 };
  if (phase === 'windup') return { width: 0.084, gap: 0, bend: -0.038, tilt: 0 };
  if (phase === 'set' || phase === 'cover' || state.cover || state.impact === 'deflected')
    return { width: 0.069, gap: 0, bend: -0.006, tilt: -0.003 };
  if (phase === 'break' || state.pulse <= 30 || state.result?.winner === 'You')
    return { width: 0.059, gap: 0.019 + breath * 0.011, bend: -0.012, tilt: 0 };
  return { width: 0.082 + breath * 0.008, gap: 0, bend: 0.027 + breath * 0.009, tilt: 0.017 };
}

export const lipSteps = 32;

export function lipPoint(pose: ReturnType<typeof expression>, index: number, thickness = 0) {
  const angle = (index * 2 * Math.PI) / lipSteps;
  const u = Math.cos(angle);
  const curve = pose.bend * (u * u - 0.5) + pose.tilt * u + (pose.wobble ?? 0) * Math.sin(2 * Math.PI * u);
  const x = u * (pose.width + thickness);
  const y = -0.135 + curve + Math.max(0, pose.gap + thickness) * Math.sin(angle);
  return { x, y };
}
