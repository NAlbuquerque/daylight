import * as T from 'three';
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

export function arena(scene: T.Scene) {
  const mat = gradient(['#a145ce', '#56228e', '#230843', '#0b0420', '#050311']);
  const pool = gradient(['#ffffff', '#ffffff66', '#ffffff15', '#ffffff00']);
  function floor(width: number, depth: number, map: T.Texture, color: string, x: number, y: number, z: number) {
    const material = new T.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false });
    const plane = mesh(scene, new T.PlaneGeometry(width, depth), material, x, y, z);
    plane.rotation.x = -Math.PI / 2;
    plane.renderOrder = y * 1000;
    return plane;
  }
  floor(7, 7, mat, 'white', 0, 0, -0.35);
  floor(2.8, 1.6, pool, '#170028', 0, 0.002, 0.05);
  for (const side of [-1, 1]) {
    floor(0.84, 1.36, pool, '#ff2699', side * 0.445, 0.003, -side * 0.205 + 0.44).material.opacity = 0.6;
    floor(0.68, 0.66, pool, 'black', side * 0.445, 0.004, -side * 0.205);
  }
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
  const flash = new T.Sprite(new T.SpriteMaterial({ map: pool, depthWrite: false, blending: T.AdditiveBlending }));
  scene.add(flash);
  const sparks = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({ color: '#ffffff' }), 24);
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
      shard.position.set(Math.cos(angle) * distance, y + Math.sin(angle) * distance - 0.15 * t * t, 0.74 + 0.22 * t);
      shard.rotation.z = angle;
      shard.scale.set(0.087, 0.012, 0.012).multiplyScalar(1 - t);
      shard.updateMatrix();
      sparks.setMatrixAt(i, shard.matrix);
    }
    sparks.instanceMatrix.needsUpdate = true;
  }
  return {
    halo,
    flash,
    impact,
    dispose: () => {
      sparks.dispose();
      pool.dispose();
      mat.dispose();
    },
  };
}
