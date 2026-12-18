import * as T from 'three';
import type { Reaction } from '../../domain/boxing';
import { mesh, segment, v } from './models';

function gradient(stops: string[]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  stops.forEach((color, i) => glow.addColorStop(i / (stops.length - 1), color));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

// A small point of light in the stands with a six-ray diffraction pattern.
// The sprites sit behind the ropes and are occluded by the fighters.
function photographers(scene: T.Scene) {
  const texture = gradient(['#ffffff', '#99dbffbc', '#68aaff46', '#3976ff00']);
  const ctx = (texture.image as HTMLCanvasElement).getContext('2d')!;
  ctx.translate(128, 128);
  ctx.fillStyle = '#efffff';
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(0, i % 3 === 0 ? 124 : 75);
    ctx.lineTo(8, 0);
    ctx.fill();
  }
  const bulbs = [-1, 1].map(() => {
    const bulb = new T.Sprite(
      new T.SpriteMaterial({
        map: texture,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    scene.add(bulb);
    return bulb;
  });
  let next = Infinity;
  let last = -Infinity;
  let event: Reaction | null = null;
  let remaining = 0;
  let side = 0;
  function draw(reaction: Reaction | null, now: number) {
    if (event !== reaction) {
      event = reaction;
      remaining =
        reaction && now - reaction.time < 400 ? (reaction.level === 4 ? 4 : reaction.level === 3 ? 2 : 1) : 0;
      next = reaction ? Math.max(last + 470, reaction.time + 85) : Infinity;
    }
    if (remaining && now >= next) {
      last = now;
      next = now + 530 + Math.random() * 170;
      remaining--;
      side = 1 - side;
      bulbs.forEach((bulb, i) => {
        const sign = i === side ? 1 : -1;
        bulb.position.set(sign * (1.05 + Math.random() * 0.48), 1.57 + Math.random() * 0.46, -2.45);
        bulb.material.rotation = Math.random() * 0.8 - 0.4;
      });
    }
    const age = now - last;
    bulbs.forEach((bulb, i) => {
      bulb.visible = !!reaction && age < 255 && (i === 0 || reaction.level >= 2);
      if (!bulb.visible) return;
      const strength = 1 - T.MathUtils.smoothstep(age, 25, 255);
      bulb.material.opacity = strength;
      bulb.scale.setScalar((i ? 0.5 : 0.77) * (0.65 + strength * 0.35));
    });
    return remaining > 0 || age < 255;
  }
  return { draw, dispose: () => texture.dispose() };
}

export function arena(scene: T.Scene) {
  const cameras = photographers(scene);
  const mat = gradient(['#a145ce', '#56228e', '#230843', '#0b0420', '#050311']);
  const pool = gradient(['#ffffff', '#ffffff66', '#ffffff15', '#ffffff00']);
  function floor(
    width: number,
    depth: number,
    map: T.Texture,
    color: string,
    x: number,
    y: number,
    z: number,
  ) {
    const material = new T.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false });
    const plane = mesh(scene, new T.PlaneGeometry(width, depth), material, x, y, z);
    plane.rotation.x = -Math.PI / 2;
    plane.renderOrder = y * 1000;
    return plane;
  }
  floor(7, 7, mat, 'white', 0, 0, -0.35);
  floor(2.8, 1.6, pool, '#170028', 0, 0.002, 0.05);
  const shadows = [-1, 1].map((side) => {
    const glow = floor(0.84, 1.36, pool, '#ff2699', side * 0.445, 0.003, -side * 0.205 + 0.44);
    glow.material.opacity = 0.6;
    const shade = floor(0.68, 0.66, pool, 'black', side * 0.445, 0.004, -side * 0.205);
    return { glow, shade };
  });
  const light = new T.SpriteMaterial({
    map: pool,
    color: '#ee007a',
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new T.Sprite(light);
  halo.scale.setScalar(1.42);
  scene.add(halo);

  const purple = new T.MeshBasicMaterial({ color: '#c16dfb' });
  const pole = new T.MeshBasicMaterial({ color: '#451267' });
  const rope = new T.CylinderGeometry(0.012, 0.012, 1, 8);
  const back = -1.66;
  const edge = 1.34;
  for (const side of [-1, 1]) {
    mesh(scene, new T.CylinderGeometry(0.068, 0.068, 1.67, 12), pole, side * edge, 0.835, back);
    for (const y of [0.4, 0.77, 1.14, 1.51]) {
      segment(mesh(scene, rope, purple), v(side * edge, y, back), v(side * edge, y, 2.8));
      mesh(scene, new T.CylinderGeometry(0.077, 0.077, 0.066, 12), purple, side * edge, y, back);
    }
  }
  for (const y of [0.4, 0.77, 1.14, 1.51]) {
    segment(mesh(scene, rope, purple), v(-edge, y, back), v(edge, y, back));
    const glow = new T.Sprite(
      new T.SpriteMaterial({ map: pool, color: '#9413ef', depthWrite: false, blending: T.AdditiveBlending }),
    );
    glow.position.set(0, y, back);
    glow.scale.set(5, 0.22, 1);
    scene.add(glow);
  }

  const lights = [];
  for (let i = 0; i < 150; i++)
    lights.push(Math.sin(i * 3.5) * 3, 1.2 + Math.sin(i * 8.73) * 0.55, -2.2 - (i % 7) * 0.47);
  const geometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(lights, 3));
  scene.add(
    new T.Points(
      geometry,
      new T.PointsMaterial({
        map: pool,
        size: 0.155,
        color: '#a368f8',
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    ),
  );
  const shape = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5;
    const radius = i % 2 ? 0.048 : 0.105;
    if (!i) shape.moveTo(0, radius);
    else shape.lineTo(Math.sin(angle) * radius, Math.cos(angle) * radius);
  }
  shape.closePath();
  const starGeometry = new T.ShapeGeometry(shape);
  const gold = new T.MeshBasicMaterial({ color: '#ffdf53', depthTest: false });
  const stars = [-1, 0, 1].map(() => {
    const star = mesh(scene, starGeometry, gold);
    star.renderOrder = 10;
    return star;
  });
  function bonus(head: T.Vector3, age: number, reduced: boolean) {
    stars.forEach((star, i) => {
      star.visible = age >= 0 && age < 1000;
      if (!star.visible) return;
      const t = reduced ? 0 : age / 1000;
      const angle = t * 4.5 + (i * 2 * Math.PI) / 3;
      star.position.copy(head);
      star.position.x += Math.sin(angle) * 0.41;
      star.position.y += 0.405 + Math.cos(angle) * 0.09;
      star.rotation.z = t * 3;
      star.scale.setScalar(reduced ? 1 : Math.min(1, age / 80, (1000 - age) / 180));
    });
  }
  const flash = new T.Sprite(
    new T.SpriteMaterial({ map: pool, depthWrite: false, blending: T.AdditiveBlending }),
  );
  scene.add(flash);
  const sparks = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({ color: '#ffffff' }),
    24,
  );
  sparks.frustumCulled = false;
  scene.add(sparks);
  const shard = new T.Object3D();
  function impact(age: number, y: number, special: boolean) {
    flash.visible = age > -15 && age < 140;
    flash.position.set(0, y, 0.8);
    flash.material.color.set(special ? '#ffbe28' : '#f7c1ff');
    flash.scale.setScalar(special ? 1.65 : 0.82);
    const t = age / (special ? 325 : 190);
    sparks.visible = t >= 0 && t < 1;
    if (!sparks.visible) return;
    sparks.count = special ? 24 : 12;
    sparks.material.color.set(special ? '#ffe07b' : '#b4f0ff');
    for (let i = 0; i < sparks.count; i++) {
      const angle = i * 2.4;
      const distance = 0.11 + (special ? 0.93 : 0.55) * (1 - (1 - t) ** 3) * (0.65 + 0.35 * Math.sin(i * 7));
      shard.position.set(
        Math.cos(angle) * distance,
        y + Math.sin(angle) * distance - 0.15 * t * t,
        0.74 + 0.22 * t,
      );
      shard.rotation.z = angle;
      shard.scale.set(0.087, 0.012, 0.012).multiplyScalar(1 - t);
      shard.updateMatrix();
      sparks.setMatrixAt(i, shard.matrix);
    }
    sparks.instanceMatrix.needsUpdate = true;
  }
  return {
    halo,
    shadows,
    cameras: cameras.draw,
    bonus,
    flash,
    impact,
    dispose: () => {
      cameras.dispose();
      sparks.dispose();
      pool.dispose();
      mat.dispose();
    },
  };
}
