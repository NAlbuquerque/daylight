import * as T from 'three';
import { expression } from './expression';
import {
  contact,
  duration,
  fallDuration,
  punchDuration,
  secondGuard,
  tired,
  incoming as nextAttack,
  matchesGuard,
  type Fight,
  type Height,
} from '../../domain/boxing';
import { segment, v, type models } from './models';

type Rig = ReturnType<typeof models>;
type Strike = Height | 'super';
const height = { high: 1.83, mid: 1.43, low: 1.163, super: 1.75 };
const ease = (t: number, from: number, to: number) => T.MathUtils.smoothstep(t, from, to);
const rotation = (pitch: number, yaw: number, roll: number) =>
  new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ'));

export function glovePose(
  side: number,
  kind: Strike,
  age: number,
  guard: number,
  sway: number,
  reduced: boolean,
  guardY = 1.34,
  heavy = false,
  rapid = false,
) {
  const power = kind === 'super',
    hook = kind === 'mid',
    low = kind === 'low';
  const upper = power || (heavy && kind === 'high');
  const hit = contact[heavy && !power ? 'heavy' : kind];
  const finish = punchDuration({ special: power, heavy, rapid });
  const position = v(side * (0.365 + sway * 0.012), 1.025 + sway * 0.014, 1.79);
  const wrist = rotation(-0.22, side * 0.42, side * 0.35);
  if (age >= 0 && age < finish) {
    // Load against the direction of travel, snap through the target, then
    // return by a lower route. Roll the wrist late in the extension.
    const load = power ? 83 : heavy ? 128 : 35;
    const retreat = ease(age, hit + 26, finish);
    const extension = ease(age, load, hit) * (1 - retreat);
    const turn = ease(age, load + 20, hit) * (1 - retreat);
    const arc = Math.sin(Math.PI * extension);
    const prep = ease(age, 0, load) * (1 - extension) * (1 - retreat);
    const offset = power ? 0.18 : hook ? 0.114 : 0.042;
    position.x += side * (hook ? 0.016 : 0.01) * prep;
    position.y -= (upper ? 0.185 : low ? 0.085 : 0.027) * prep;
    position.z += 0.075 * prep;
    position.lerp(v(side * offset, height[kind], power ? 0.676 : kind === 'high' ? 0.56 : 0.34), extension);
    position.x += side * arc * (hook ? 0.26 : 0.052);
    position.y += arc * (upper ? -0.32 : low ? -0.15 : hook ? 0.07 : 0.026) - retreat * arc * 0.14;
    const end = upper
      ? rotation(-0.54, side * 0.14, side * 0.08).multiply(rotation(0, side * 2.48, 0))
      : hook
        ? rotation(-1.4, side * 0.88, side * 0.21)
        : low
          ? rotation(-1.35, side * 0.39, side * 0.09).multiply(rotation(0, side * 1.06, 0))
          : rotation(-1.16, side * 0.17, 0);
    wrist.slerp(end, turn);
    if (reduced) {
      position.lerp(v(side * 0.365, 1.025, 1.79), 0.56);
      wrist.slerp(rotation(-0.22, side * 0.42, side * 0.35), 0.4);
    }
  }
  position.lerp(v(side * 0.207, guardY, 1.81), guard);
  wrist.slerp(rotation(-0.07, side * 0.86, side * 0.12), guard);
  const elbow = v(side * 0.56, 0.23, 2.32).lerp(v(side * 0.31, 0.5, 2.18), guard);
  if (upper && !reduced) {
    elbow.lerp(
      v(side * 0.25, 0.24, 1.2),
      ease(age, 65, hit) * (1 - ease(age, hit + 25, finish)) * (1 - guard),
    );
  }
  if (kind === 'mid' && !reduced) {
    const open = ease(age, 30, hit) * (1 - ease(age, hit + 25, finish)) * (1 - guard);
    elbow.lerp(v(side * 1.12, 1.25, 1.42), open);
  }
  return { position, wrist, elbow };
}

// Fold at the knees before the shoulders reach the mat. On the way up,
// sit forward first, then plant the feet and push through the legs.
export function knockdownPose(state: Fight, age: number, reduced: boolean) {
  if (state.you && state.pulse) return { fall: 0, tilt: 0 };
  if (reduced) return { fall: 1, tilt: 1 };
  if (state.phase === 'rising') {
    const t = age / duration(state);
    return { fall: 1 - ease(t, 0.21, 0.98), tilt: 1 - ease(t, 0, 0.59) - 0.22 * Math.sin(Math.PI * t) };
  }
  const t = age / fallDuration;
  return {
    fall: ease(t, 0.06, 0.73),
    tilt: ease(t, 0.18, 0.83) - 0.06 * Math.sin(Math.PI * ease(t, 0.83, 1)),
  };
}

export function animate(
  rig: Rig,
  state: Fight,
  now: number,
  phaseAge: number,
  guard: Record<'left' | 'right', number>,
  guardY: number,
  reduced: boolean,
) {
  const { phase, last, punches } = state;
  const down = knockdownPose(state, phaseAge, reduced);
  const fall = state.pulse ? 0 : down.fall;
  const tilt = state.pulse ? 0 : down.tilt;
  const t = reduced ? 0 : now * 0.001;
  const sway = Math.sin(t * 3.8),
    breath = Math.sin(t * 6.2);
  const kind = last?.height ?? 'high';
  const power = last?.special ?? false;
  const age = last ? now - last.time : Infinity;
  const sinceHit = last && !last.missed ? now - last.due : Infinity;
  const stagger =
    phase === 'rush'
      ? ease(phaseAge, 40, 180) * (1 - ease(phaseAge, duration(state) - 230, duration(state)))
      : phase === 'stagger'
        ? ease(phaseAge, 110, 205) * (1 - ease(phaseAge, 330, 710))
        : 0;
  const recoil = ease(sinceHit, 0, 52) * (1 - ease(sinceHit, 120, power ? 540 : 290));
  const sign = last?.hand === 'left' ? 1 : -1;
  const hurt = last?.deflected ? 0 : recoil * (reduced ? 0.15 : power ? 1.8 : last?.heavy ? 1.38 : 1);
  const cover = last?.deflected && !last.missed ? 1 - ease(sinceHit, 80, 240) : 0;
  const incoming = nextAttack(state);
  const incomingSide = incoming.hand === 'left' ? -1 : 1;
  const defended = phase === 'strike' ? state.blocked : matchesGuard(state.guard, incoming);
  const hook = incoming.name === 'Hook',
    uppercut = incoming.name === 'Uppercut';
  const clock = phase === 'windup' ? phaseAge - duration(state) : phase === 'strike' ? phaseAge : Infinity;
  const wind = ease(clock, -duration(state), -duration(state) + 480) * (1 - ease(clock, -165, -25));
  const jab = ease(clock, -145, 0) * (1 - ease(clock, 36, 260));
  const staggerBack = reduced ? 0 : stagger;
  const spare = secondGuard(state);
  const shell =
    phase === 'cover' || phase === 'set'
      ? ease(phaseAge, 0, 140)
      : phase === 'windup'
        ? 1 - ease(phaseAge, 0, 250)
        : 0;
  const pull = phase === 'retreat' ? ease(phaseAge, 0, 430) * (1 - ease(phaseAge, 1100, 1500)) : 0;
  const stepBack = reduced ? 0 : pull;
  const shuffle = stepBack * Math.sin(phaseAge * 0.014);
  // Walk from the back corner in four steps. Reverse the same route at
  // the bell so the start of the next round picks up in the same pose.
  const walk = reduced
    ? 0
    : phase === 'ready'
      ? 1
      : phase === 'walk'
        ? 1 - ease(phaseAge, 0, duration(state))
        : phase === 'break'
          ? ease(phaseAge, 0, duration(state))
          : 0;
  const stride = Math.sin(walk * Math.PI * 4);
  const depth = -0.89 * stepBack - 1.09 * walk;
  const lateral = 0.47 * walk - 0.055 * stride;
  const leanBack = tilt * 1.39;
  const chestDrop = 1 - Math.cos(leanBack);
  const bodyHit = kind !== 'high';
  const dip =
    0.024 * breath +
    0.052 * stride ** 2 +
    shuffle * 0.055 -
    (uppercut ? 0.29 : hook ? 0.13 : 0.045) * wind +
    (power ? 0.065 : bodyHit ? -0.155 : -0.04) * hurt;
  const hips = v(
    lateral - 0.03 + sway * 0.047 + incomingSide * (hook ? 0.11 : 0.05) * wind,
    0.927 + 0.57 * dip - 0.74 * fall,
    depth - 0.34 * fall,
  );
  rig.hips.position.copy(hips);
  rig.hips.rotation.x = -leanBack * 0.65;
  rig.hips.rotation.y =
    0.18 + 0.19 * stride + 0.1 * sway - incomingSide * (-0.28 * wind + 0.46 * jab) + sign * 0.2 * hurt;
  for (const { side, thigh, shin, shorts, hem, knee, foot } of rig.legs) {
    const joint = hips.clone().add(v(side * 0.087, 0, 0));
    const ankle = foot.position;
    const lift = stepBack * Math.max(0, side * Math.sin(phaseAge * 0.014)) + Math.max(0, side * stride);
    const step = 4 * walk - (side === 1 ? 0 : 1);
    const plant = (ease(step, 0, 1) + ease(step, 2, 3)) / 2;
    ankle.x = side * (0.445 - 0.16 * plant) + 0.47 * plant;
    ankle.z = -side * 0.205 - 0.89 * stepBack - 1.09 * plant + 0.12 * lift + 0.18 * fall;
    ankle.y = 0.108 + 0.13 * lift;
    const bend = knee.position.lerpVectors(joint, ankle, 0.49);
    bend.x += side * (0.12 - dip * 0.15);
    bend.z += (0.155 - dip * 0.56) * (1 - fall);
    bend.y += 0.25 * fall;
    segment(thigh, joint, bend);
    segment(shin, bend, ankle);
    segment(shorts, joint, bend.clone().lerp(joint, 0.56));
    segment(hem, joint.clone().lerp(bend, 0.41), joint.clone().lerp(bend, 0.45));
  }

  const shoulder = v(
    hips.x + 0.068 * sway + sign * hurt * 0.13 - 0.115 * wind * -incomingSide,
    1.49 + dip - 0.74 * fall - 0.52 * chestDrop,
    depth +
      0.027 -
      0.27 * staggerBack -
      0.14 * wind +
      0.33 * jab -
      0.19 * hurt -
      0.34 * fall -
      0.52 * Math.sin(leanBack),
  );
  const head = rig.head.position
    .copy(shoulder)
    .add(
      v(
        0.028 + sign * (bodyHit ? 0.01 : 0.093) * hurt + 0.076 * jab,
        0.373 - 0.31 * chestDrop,
        0.095 - 0.11 * hurt - 0.32 * Math.sin(leanBack),
      ),
    );
  rig.head.rotation.set(
    -0.12 + (power ? -0.23 : bodyHit ? 0.27 : -0.28) * hurt + 0.13 * wind - 0.72 * tilt,
    -0.13 * sway + sign * hurt * (power ? 0.17 : bodyHit ? 0.25 : 0.39),
    0.095 - incomingSide * wind * 0.22 + 0.24 * staggerBack - 0.12 * sway - sign * 0.3 * hurt,
  );
  rig.ribbons.rotation.z = 0.17 * Math.sin(7 * t) + 0.28 * hurt;
  rig.eyes.scale.y = 1 - 0.84 * Math.max(last?.deflected ? 0 : recoil, fall);
  rig.setMouth(expression(state, sinceHit, breath), now, reduced || phase === 'break' || phase === 'over');
  segment(rig.spine, hips, head);

  for (const { side, upper, elbow, forearm, node } of rig.arms) {
    const lead = side === incomingSide;
    const attack = lead ? jab : 0;
    const block = side === -sign ? cover : 0;
    const shoulderJoint = shoulder.clone().add(v(side * 0.031, 0, 0));
    node.position
      .copy(shoulder)
      .add(v(side * (lead ? 0.384 : 0.333), (lead ? -0.02 : 0.098) + 0.042 * breath, lead ? 0.47 : 0.275));
    node.position.x += side * (power ? 0.125 * ease(age, 0, 165) * (1 - ease(age, 235, 450)) : 0);
    node.position.y += wind * (lead ? (uppercut ? -0.34 : hook ? 0.25 : -0.06) : 0.1) - staggerBack * 0.22;
    node.position.x += side * staggerBack * 0.145;
    node.position.z -= wind * (lead ? 0.32 : 0);
    node.position.x += wind * side * (lead ? (hook ? 0.25 : 0.095) : -0.12);
    // Tap the gloves together once per beat on the way back. On the set
    // both hands cover the face, then one loads and exposes its side.
    node.position.lerp(v(side * (0.26 + shuffle * 0.09), 1.58 + shuffle * 0.08, depth + 0.46), pull);
    node.position.lerp(v(side * 0.16, 1.69, 0.55), shell);
    if (state.cover && (!lead || phase !== 'windup')) {
      const raised = phase === 'windup' ? ease(phaseAge, 0, 180) : ease(sinceHit, 50, 230);
      node.position.lerp(v(side * 0.155, height[state.cover], 0.51), raised);
    }
    if (spare && side === 1 && phase !== 'windup')
      node.position.lerp(v(0.09, height[spare], 0.51), ease(sinceHit, 50, 230));
    node.position.x += side * fall * 0.22;
    node.position.y += side * stride * 0.085 - walk * 0.17 - 0.13 * fall;
    node.position.z += side * stride * 0.12 - 0.27 * fall;
    node.position.lerp(v(side * 0.09, height[kind], 0.47), block);
    const extension = reduced ? 1.08 : defended ? 1.49 : 2.22;
    const targetY = hook ? 1.59 : uppercut ? 1.12 : 1.34;
    node.position.lerp(v(side * (defended ? 0.207 : 0.12), targetY, extension), attack);
    if (lead && hook) {
      node.position.x +=
        side * (0.31 * Math.sin(attack * Math.PI) - (defended ? 0 : 0.28 * attack * ease(clock, 0, 100)));
    }
    if (lead && uppercut) node.position.y -= 0.39 * Math.sin(attack * Math.PI);
    const turn = hook
      ? rotation(1.22, -side * 0.84, -side * 0.33)
      : uppercut
        ? rotation(0.59, 0.2, 0.05)
        : rotation(1.52, -0.12, 0);
    node.quaternion.copy(rotation(0.175, -side * 0.4, side * 0.28)).slerp(turn, attack);
    const wrist = v(0, -0.213, 0).applyQuaternion(node.quaternion).add(node.position);
    // Bend the elbow away from the chest, straightening as the wrist extends.
    const axis = wrist.clone().sub(shoulderJoint);
    const reach = axis.length();
    axis.normalize();
    const bend = v(side * 0.43, -1, -0.31);
    bend.addScaledVector(axis, -bend.dot(axis)).normalize();
    elbow.position
      .lerpVectors(shoulderJoint, wrist, 0.5)
      .addScaledVector(bend, Math.sqrt(Math.max(0, 0.35 ** 2 - (reach * 0.5) ** 2)));
    segment(upper, shoulderJoint, elbow.position);
    segment(forearm, elbow.position, wrist);
  }

  rig.setTired(tired(state));
  for (const { hand, side, node, forearm } of rig.hands) {
    const queued = punches[hand];
    const punch = queued && queued.time > now && last?.special ? last : queued;
    const pose = glovePose(
      side,
      punch?.special ? 'super' : (punch?.height ?? 'high'),
      punch ? now - punch.time : Infinity,
      guard[hand],
      breath * side,
      reduced,
      guardY,
      punch?.heavy,
      punch?.rapid,
    );
    node.position.copy(pose.position);
    node.position.y -= 0.15 * walk + (state.you ? 0 : 0.18 * down.fall);
    if (!reduced) node.position.y -= 1.1 * fall;
    node.quaternion.copy(pose.wrist);
    const wrist = v(0, -0.252, 0).applyQuaternion(node.quaternion).add(node.position);
    segment(forearm, wrist, pose.elbow);
  }

  const flash = ease(sinceHit, -15, 14) * (1 - ease(sinceHit, 14, 140));
  const shake =
    phase === 'strike' && !state.blocked && !state.dodged
      ? Math.sin(phaseAge * 0.058) * (1 - ease(phaseAge, 0, 205))
      : 0;
  return {
    opponentFall: reduced ? 0 : fall,
    playerFall: state.you || reduced ? 0 : down.fall * 0.6 + down.tilt * 0.4,
    flash,
    sinceHit,
    target: height[power ? 'super' : kind],
    shake: reduced ? 0 : shake * 0.036 + flash * (power ? 0.029 : 0.01),
  };
}
