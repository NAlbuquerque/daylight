import * as T from 'three';
import { lipPoint, lipSteps, type expression } from './expression';

export const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const up = v(0, 1, 0);

// A single lighting pass with a bright grazing edge, broad softbox and tight
// highlights. The reflections move across the padding as each glove rolls.
function enamel(base: string, edge: string, gloss = 1) {
  return new T.ShaderMaterial({
    uniforms: {
      base: { value: new T.Color(base) },
      edge: { value: new T.Color(edge) },
      gloss: { value: gloss },
    },
    vertexShader: `
      varying vec3 normalEye, view;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        view = -p.xyz;
        normalEye = normalMatrix * normal;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform vec3 base, edge;
      uniform float gloss;
      varying vec3 normalEye, view;
      void main() {
        vec3 n = normalize(normalEye), eye = normalize(view);
        float rim = 1. - max(dot(n, eye), 0.);
        float light = max(dot(n, vec3(-.43,.85,.29)), 0.);
        float spec = max(dot(reflect(-eye,n), vec3(-.52,.84,-.15)), 0.);
        float bounce = max(dot(n, vec3(.84,.45,-.29)), 0.);
        vec3 color = base * (.065 + 1.25 * light) + edge * (.45 * pow(rim, 2.) + .6 * pow(bounce, 4.));
        color += gloss * (edge + .6) * (.14 * pow(spec, 12.) + .93 * pow(spec, 105.));
        gl_FragColor = vec4(mix(color, edge * 1.6, smoothstep(.49,.72,rim)), 1.);
        #include <colorspace_fragment>
      }`,
  });
}

export function mesh<M extends T.Material>(
  parent: T.Object3D,
  geometry: T.BufferGeometry,
  material: M,
  x = 0,
  y = 0,
  z = 0,
) {
  const object = new T.Mesh(geometry, material);
  parent.add(object);
  object.position.set(x, y, z);
  return object;
}

function group(parent: T.Object3D) {
  const node = new T.Group();
  parent.add(node);
  return node;
}

export function segment(object: T.Mesh, a: T.Vector3, b: T.Vector3) {
  object.position.lerpVectors(a, b, 0.5);
  const axis = b.clone().sub(a);
  object.scale.y = axis.length();
  object.quaternion.setFromUnitVectors(up, axis.normalize());
}

// Horizontal cross sections run from wrist to knuckles. Vary both radii
// and the palm offset so the glove curves over the fingertips.
function padding(rows: number[][]) {
  const vertices = [],
    triangles = [];
  const steps = 40;
  for (const [j, [y, width, depth, offset = 0]] of rows.entries()) {
    for (let i = 0; i < steps; i++) {
      const angle = (2 * Math.PI * i) / steps;
      vertices.push(width * Math.cos(angle), y, depth * Math.sin(angle) + offset);
      if (!j) continue;
      const a = j * steps + i,
        b = j * steps + ((i + 1) % steps);
      triangles.push(a - steps, a, b, b, b - steps, a - steps);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return geometry;
}

// A single reusable ribbon follows the sphere as the jaw opens and closes.
function mouth(head: T.Group) {
  const geometry = new T.BufferGeometry();
  const vertices = new T.BufferAttribute(new Float32Array(lipSteps * 6), 3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position', vertices);
  const triangles = [];
  for (let i = 0; i < lipSteps; i++) {
    const a = i * 2,
      b = ((i + 1) % lipSteps) * 2;
    triangles.push(a, b, a + 1, b, b + 1, a + 1);
  }
  geometry.setIndex(triangles);
  mesh(head, geometry, new T.MeshBasicMaterial({ color: '#ff9aca', side: T.DoubleSide })).frustumCulled = false;
  let previous: number | undefined;
  return (pose: ReturnType<typeof expression>, now: number, instant: boolean) => {
    const blend = instant || previous === undefined ? 1 : 1 - Math.exp(-(now - previous) / 38);
    previous = now;
    for (let i = 0; i < vertices.count; i++) {
      const edge = i % 2 ? -0.009 : 0.01;
      const goal = lipPoint(pose, Math.floor(i / 2), edge);
      const x = T.MathUtils.lerp(vertices.getX(i), goal.x, blend);
      const y = T.MathUtils.lerp(vertices.getY(i), goal.y, blend);
      vertices.setXYZ(i, x, y, Math.sqrt(0.325 ** 2 - x * x - y * y));
    }
    vertices.needsUpdate = true;
  };
}

export function models(scene: T.Scene) {
  const ball = new T.SphereGeometry(1, 32, 22);
  const flat = (color: string) => new T.MeshBasicMaterial({ color });
  const pink = enamel('#ff147e', '#ff81c2');
  const dark = enamel('#65002d', '#ff509c', 0.35);
  const white = flat('#fff8ff');
  const neon = flat('#ff9aca');
  const leather = padding([
    [-0.15, 0, 0],
    [-0.14, 0.103, 0.08],
    [-0.095, 0.132, 0.112],
    [-0.04, 0.153, 0.132],
    [0.04, 0.161, 0.144, -0.008],
    [0.093, 0.152, 0.138, -0.014],
    [0.13, 0.128, 0.121, -0.016],
    [0.157, 0.088, 0.083, -0.014],
    [0.172, 0.045, 0.04, -0.009],
    [0.176, 0, 0],
  ]);
  const cuff = padding([
    [-0.274, 0, 0],
    [-0.273, 0.096, 0.082],
    [-0.262, 0.112, 0.097],
    [-0.15, 0.118, 0.105],
    [-0.125, 0.112, 0.097],
    [-0.118, 0, 0],
  ]);
  const blue = enamel('#006bf5', '#69daff');
  function setTired(tired: boolean) {
    blue.uniforms.base.value.set(tired ? '#ec6915' : '#006bf5');
    blue.uniforms.edge.value.set(tired ? '#ffdc67' : '#69daff');
  }
  const navy = enamel('#002568', '#3dbaff', 0.6);
  const ice = flat('#a3efff');
  const trim = new T.TorusGeometry(0.118, 0.005, 8, 40);
  const limb = new T.CylinderGeometry(0.042, 0.042, 1, 12);
  const arm = new T.CylinderGeometry(0.057, 0.072, 1, 20);
  const sleeve = enamel('#02134d', '#2386fe', 0.13);
  const stripe = new T.BoxGeometry(0.063, 0.012, 0.008);
  function glove(side: number, player: boolean) {
    const node = group(scene);
    const shell = group(node);
    shell.scale.x = -side;
    const main = player ? blue : pink,
      wrist = player ? navy : dark,
      line = player ? ice : neon;
    mesh(shell, leather, main);
    const thumb = mesh(shell, ball, main, 0.127, -0.047, -0.045);
    thumb.scale.set(0.066, 0.109, 0.081);
    thumb.rotation.z = -0.39;
    mesh(shell, cuff, wrist);
    for (const y of [-0.252, -0.15]) {
      const ring = mesh(shell, trim, line, 0, y);
      ring.rotation.x = Math.PI / 2;
      ring.scale.y = 0.91;
      if (y < -0.2) ring.scale.multiplyScalar(0.967);
    }
    for (const sign of [-1, 1]) {
      mesh(shell, stripe, line, 0.027 * sign, -0.203, 0.103).rotation.z = -0.42 * sign;
    }
    const forearm = mesh(scene, player ? arm : limb, player ? sleeve : pink);
    return { node, forearm };
  }

  function tube(parent: T.Object3D, points: T.Vector3[], radius: number, material: T.Material) {
    return mesh(parent, new T.TubeGeometry(new T.CatmullRomCurve3(points), 22, radius, 7), material);
  }

  const head = group(scene);
  mesh(head, new T.SphereGeometry(0.32, 48, 32), enamel('#18041f', '#ff438c', 0.04));
  mesh(head, new T.CylinderGeometry(0.307, 0.329, 0.091, 48, 1, true), pink, 0, 0.089);
  const eyes = group(head);
  for (const side of [-1, 1]) {
    const eye = new T.Shape();
    eye.moveTo(-0.057, -0.017);
    eye.lineTo(0.069, 0.039);
    eye.quadraticCurveTo(0.049, -0.075, -0.057, -0.017);
    const slit = mesh(eyes, new T.ShapeGeometry(eye), white, side * 0.118, -0.023, 0.301);
    slit.rotation.y = side * 0.39;
    slit.scale.x = side;
  }
  const setMouth = mouth(head);
  const ribbons = group(head);
  ribbons.position.set(0.28, 0.09, -0.07);
  for (const side of [-1, 1]) {
    const tail = new T.PlaneGeometry(0.43, 0.073, 16, 1);
    const pos = tail.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getX(i) + 0.215;
      pos.setXYZ(i, t, pos.getY(i) * (1 - t) + 0.038 * Math.sin(t * 12), -0.18 * t);
    }
    tail.computeVertexNormals();
    mesh(ribbons, tail, pink).rotation.z = side * 0.25;
  }

  const hips = group(scene);
  mesh(hips, new T.CylinderGeometry(0.165, 0.184, 0.139, 32), dark);
  mesh(hips, new T.CylinderGeometry(0.172, 0.174, 0.078, 32), pink, 0, 0.068);
  tube(
    hips,
    [
      v(-0.105, 0.066, 0.142),
      v(-0.047, 0.066, 0.17),
      v(-0.019, 0.094, 0.177),
      v(0.005, 0.038, 0.177),
      v(0.026, 0.083, 0.177),
      v(0.048, 0.066, 0.17),
      v(0.105, 0.066, 0.142),
    ],
    0.006,
    white,
  );
  const spine = mesh(scene, limb, pink);
  spine.scale.x = spine.scale.z = 1.35;
  const legs = [-1, 1].map((side) => {
    const shorts = mesh(scene, new T.CylinderGeometry(0.108, 0.134, 1, 20), dark);
    const hem = mesh(scene, new T.CylinderGeometry(0.132, 0.137, 1, 20, 1, true), neon);
    const thigh = mesh(scene, limb, pink),
      shin = mesh(scene, limb, pink);
    const knee = mesh(scene, ball, pink);
    knee.scale.setScalar(0.042);
    const foot = group(scene);
    foot.position.set(side * 0.445, 0.108, -side * 0.205);
    foot.rotation.y = side * 0.57;
    mesh(foot, ball, dark, 0, -0.026, 0.062).scale.set(0.112, 0.082, 0.19);
    mesh(foot, new T.CylinderGeometry(0.103, 0.095, 0.138, 24), dark, 0, 0.033);
    mesh(foot, ball, neon, 0, -0.08, 0.065).scale.set(0.114, 0.021, 0.189);
    for (let i = 0; i < 3; i++) mesh(foot, stripe, neon, 0, 0.076 - i * 0.027, 0.108 + i * 0.044).scale.x = 1.6;
    return { side, thigh, shin, shorts, hem, knee, foot };
  });
  const arms = [-1, 1].map((side) => {
    const elbow = mesh(scene, ball, pink);
    elbow.scale.setScalar(0.042);
    return { side, elbow, upper: mesh(scene, limb, pink), ...glove(side, false) };
  });
  const hands = (['left', 'right'] as const).map((hand, i) => {
    const side = i ? 1 : -1;
    return { side, hand, ...glove(side, true) };
  });
  return { head, eyes, setMouth, setTired, ribbons, hips, spine, legs, arms, hands };
}
