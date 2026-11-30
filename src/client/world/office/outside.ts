// The view out of the office window (+x): a parking lot with a lane a car drives along,
// lollipop trees, hedges, the office park across the way and drifting clouds; or, in the fire skin,
// the same lot under a red sky with burnt snags, a burning ridge and rising smoke.

import * as THREE from 'three';
import { box, merged, place, radialSprite, skyDome, tint, vc, type Rng } from '../util';
import type { Daylight } from './daylight';
import { ball, car, cylAt, rbox, shade, tree } from './kit';
import { lotTex } from './textures';

const GROUND = -0.6;

type Updater = (dt: number, t: number) => void;

export function buildOutside({ fine, r, quality, flameMaterial, day }: { fine: boolean; r: Rng; quality: string; flameMaterial: () => THREE.ShaderMaterial; day: Daylight }) {
  const group = new THREE.Group();
  const updaters: Updater[] = [];
  const parts: THREE.BufferGeometry[] = [];

  // the sky (and at night its stars) for the time of day
  const sky = skyDome(300, day.sky);
  group.add(sky);
  if (day.stars) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 400; i++) { const p = new THREE.Vector3(0.4 + r() * 0.6, 0.12 + r() * 0.9, r() * 2 - 1).normalize().multiplyScalar(280); pts.push(p); }
    const stars = new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts), new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false }));
    group.add(stars);
  }
  // what glows outside after dark: the lot's lamps and the office park's windows
  const glow: THREE.BufferGeometry[] = [];

  // ground, lot, curbs, hedges
  parts.push(place(tint(new THREE.PlaneGeometry(240, 240), fine ? 0x3a2418 : 0x9bc53d), 60, GROUND, 0, -Math.PI / 2));
  parts.push(place(tint(new THREE.PlaneGeometry(1.6, 50), fine ? 0x5a4636 : 0xe8dcc8), 12.2, GROUND + 0.01, 0, -Math.PI / 2)); // sidewalk
  for (let z = -22; z <= 22; z += 2.2) {
    if (fine) { parts.push(rbox(1.0, 0.45, 2.0, z % 4 ? 0x2a1a10 : 0x3a2414, 13.3, GROUND, z, 0, 0.2, 1)); continue; }
    parts.push(rbox(1.0, 0.65, 2.0, z % 4.4 ? 0x5fb760 : 0x4fa552, 13.3, GROUND, z, 0, 0.3, 2));
  }
  parts.push(box(0.25, 0.14, 50, fine ? 0x6a5a4a : 0xf2efe6, 13.95, GROUND, 0));

  const lotMat = new THREE.MeshStandardMaterial({ map: lotTex(fine), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const lot = new THREE.Mesh(new THREE.PlaneGeometry(16, 48), lotMat);
  lot.rotation.x = -Math.PI / 2; lot.position.set(22, GROUND + 0.01, 0);
  group.add(lot);

  // parked cars in two rows, noses toward the stall lines
  const carCols = fine ? [0x2a201c, 0x3a2a24, 0x241c18] : [0xef476f, 0xffffff, 0x5bc0eb, 0xffd166, 0x9bc53d, 0xb388eb, 0xff8a5b];
  for (let i = 0; i < 20; i++) {
    const row = i < 10 ? 0 : 1, k = i % 10;
    if (r() < 0.25) continue;
    const z = -19 + k * 4.2 + r.range(-0.2, 0.2), x = row ? 27 : 17;
    car(parts, x, GROUND, z, row ? Math.PI : 0, r.pick(carCols), fine ? 0x1a1210 : 0xd6f1ff);
  }
  // lamp posts
  for (const z of [-14, 0, 14]) {
    parts.push(cylAt(0.08, 0.1, 5, fine ? 0x1a1410 : 0x3d405b, 22, GROUND + 2.5, z, 0, 0, 0, 8));
    parts.push(rbox(1.0, 0.18, 0.4, fine ? 0x1a1410 : 0x3d405b, 21.8, GROUND + 4.9, z, 0, 0.06, 1));
    if (!fine) glow.push(ball(0.16, 0xfff6d8, 21.5, GROUND + 4.82, z, 2.2, 0.5, 1.2, [10, 6]));
  }

  if (!fine) {
    // trees around the lot
    for (let i = 0; i < 30; i++) {
      const x = 10 + r() * 50, z = -40 + r() * 80;
      if (x > 13.5 && x < 31 && Math.abs(z) < 24) continue;
      tree(parts, x, GROUND, z, 0.9 + r() * 0.8, r() < 0.35 ? 'pine' : 'round', r() < 0.5 ? [0x5fb760, 0x3f8f45, 0x7cc46a] : [0x7cc46a, 0x5fb760, 0x3f8f45]);
    }
    // the office park across the way: two pastel blocks with window bands
    for (const [bx, bz, w, h, col] of [[56, -16, 18, 10, 0xe07a5f], [62, 12, 24, 14, 0xffd6a5]] as const) {
      parts.push(rbox(10, h, w, col, bx, GROUND, bz, 0, 0.6, 2));
      for (let fl = 0; fl < Math.floor(h / 3.2); fl++) glow.push(rbox(0.2, 1.4, w - 2, 0xffffff, bx - 5.02, GROUND + 1.4 + fl * 3.2, bz, 0, 0.08, 1));
      parts.push(rbox(10.4, 0.4, w + 0.4, shade(col, -0.1), bx, GROUND + h, bz, 0, 0.1, 1));
    }
    // hills
    for (const [x, z, rad, col] of [[110, -50, 40, 0x7cc46a], [120, 20, 50, 0x8fd16a], [100, 70, 34, 0x6bb85e]] as const) parts.push(ball(rad, col, x, GROUND - rad * 0.55, z, 1, 0.6, 1, [24, 12]));
  } else {
    // burnt snags and a smouldering ridge
    for (let i = 0; i < 46; i++) {
      const x = 10 + r() * 60, z = -40 + r() * 80, h = 3 + r() * 8;
      if (x > 13.5 && x < 31 && Math.abs(z) < 24) continue;
      parts.push(cylAt(0.08, 0.22, h, 0x141110, x, GROUND + h / 2, z, 0, 0, r.range(-0.08, 0.08), 6));
      if (r() < 0.7) parts.push(cylAt(0.03, 0.07, h * 0.35, 0x141110, x, GROUND + h * 0.65, z, 0, r() * 6, 0.9, 5));
    }
    for (const [bx, bz, w, h] of [[56, -16, 18, 10], [62, 12, 24, 14]]) {
      parts.push(rbox(10, h, w, 0x241612, bx, GROUND, bz, 0, 0.6, 2));
      for (let fl = 0; fl < Math.floor(h / 3.2); fl++) parts.push(rbox(0.2, 1.4, w - 2, fl % 2 ? 0xff7a18 : 0x5a2010, bx - 5.02, GROUND + 1.4 + fl * 3.2, bz, 0, 0.08, 1));
    }
    for (const [x, z, rad] of [[110, -50, 40], [120, 20, 50], [100, 70, 34]]) parts.push(ball(rad, 0x1e0e0a, x, GROUND - rad * 0.55, z, 1, 0.6, 1, [24, 12]));
  }
  group.add(merged(parts, vc({ roughness: 1 }), { cast: false, receive: false }));

  if (!fine) {
    // a car looking for a spot, forever
    const drive: THREE.BufferGeometry[] = [];
    car(drive, 0, 0, 0, 0, 0xff8a5b);
    const mover = merged(drive, vc({ roughness: 0.6 }), { cast: false, receive: false });
    group.add(mover);
    const loop = 70;
    let s = r() * loop;
    updaters.push((dt) => {
      s = (s + dt * 3.2) % loop;
      mover.position.set(22, GROUND, -35 + s);
      mover.rotation.y = -Math.PI / 2;
    });
    // clouds: puffy clusters drifting past
    const clouds: THREE.Object3D[] = [];
    const cloudMat = vc({ roughness: 1 });
    for (let i = 0; i < (quality === 'low' ? 5 : 9); i++) {
      const puffs: THREE.BufferGeometry[] = [];
      const n = 4 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) puffs.push(ball(2 + r() * 1.6, k % 2 ? 0xffffff : 0xf4f8ff, (k - n / 2) * 2.2, r() * 1.2, r.range(-1, 1), 1, 0.75, 1, [10, 7]));
      const c = merged(puffs, cloudMat, { cast: false, receive: false });
      c.position.set(r.range(45, 120), r.range(16, 32), r.range(-90, 90));
      c.rotation.y = Math.PI / 2 + r.range(-0.3, 0.3);
      c.userData.v = r.range(0.6, 1.4);
      group.add(c); clouds.push(c);
    }
    updaters.push((dt) => { for (const c of clouds) { c.position.z += c.userData.v * dt; if (c.position.z > 100) c.position.z = -100; } });
  } else {
    // the ridge is burning; smoke climbs off it
    const flames: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(6 + r() * 6, 5 + r() * 5), flameMaterial());
      m.position.set(r.range(40, 70), GROUND + 2.5 + r() * 3, r.range(-40, 40));
      m.rotation.y = -Math.PI / 2;
      group.add(m); flames.push(m);
    }
    // the car that caught
    const carFlame = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.4), flameMaterial());
    carFlame.position.set(17, GROUND + 2.0, -2.2); carFlame.rotation.y = -Math.PI / 2;
    group.add(carFlame); flames.push(carFlame);
    const plumeTex = radialSprite('rgba(30,14,10,0.8)', 'rgba(30,14,10,0)');
    const plumes: THREE.Sprite[] = [];
    for (let i = 0; i < (quality === 'low' ? 10 : 22); i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: plumeTex, transparent: true, depthWrite: false, fog: false }));
      const src = flames[i % flames.length].position;
      s.userData = { src: src.clone(), life: r() };
      plumes.push(s); group.add(s);
    }
    updaters.push((dt, t) => {
      for (const f of flames) f.material.uniforms.time.value = t;
      for (const s of plumes) {
        const u = s.userData as { src: THREE.Vector3; life: number }; u.life += dt * 0.05; if (u.life > 1) u.life -= 1;
        const k = u.life;
        s.position.set(u.src.x + k * 4, u.src.y + k * 22, u.src.z + k * 10);
        const sc = 4 + k * 18; s.scale.set(sc, sc, 1);
        s.material.opacity = Math.sin(k * Math.PI) * 0.75;
      }
    });
  }

  if (glow.length) {
    // window glass by day, warm lit windows and lamps by night
    const lit = new THREE.MeshStandardMaterial({ vertexColors: true, color: day.lamps > 0.5 ? 0xffe2a8 : 0x8ecae6, emissive: 0xffd9a0, emissiveIntensity: day.lamps * 0.9, roughness: 0.4, fog: day.lamps < 0.5 });
    const m = merged(glow, lit);
    m.castShadow = false;
    group.add(m);
  }
  return { group, update: (dt: number, t: number) => { for (const u of updaters) u(dt, t); } };
}
