// Things in the air over the city: a cozy blimp, an airliner on its way to SFO, and Karl the Fog
// as soft toon billows that roll in through the Gate and over the Marin headlands.
// Positions are in city space (the caller adds these to the turned city group).

import * as THREE from 'three';
import { canvasTexture, cyl, place, radialSprite, tint, vc } from '../../util.js';
import { GROUND, SEA, ll } from './geo.js';
import { rb, mergeGeos, type CityCtx } from './kit.js';
import type { Quality } from '../../../shared/types.js';

export function buildBlimp(ctx: CityCtx) {
  const [bx0, bz0] = ll(37.8085, -122.4300); // over the bay off Fort Mason
  const { group, updaters, night } = ctx;
  const g = new THREE.Group();
  const skin = canvasTexture(256, 64, (c, w, h) => {
    c.fillStyle = '#fff8ee'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#5b8def'; c.fillRect(0, h * 0.42, w, h * 0.16);
    c.fillStyle = '#ffd166'; c.fillRect(0, h * 0.58, w, h * 0.05);
  });
  const env = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 16).scale(9, 9, 30), new THREE.MeshStandardMaterial({ map: skin, roughness: 0.6, emissive: 0xffffff, emissiveMap: skin, emissiveIntensity: 0 }));
  g.add(env);
  const parts: THREE.BufferGeometry[] = [];
  for (const [rx, ry] of [[0, 0], [0, Math.PI / 2], [0, Math.PI], [0, -Math.PI / 2]]) {
    const fin = new THREE.BoxGeometry(0.8, 9, 7).translate(0, 7.5, 0);
    fin.rotateZ(ry); fin.translate(0, 0, -24);
    parts.push(tint(fin, 0xef476f));
    void rx;
  }
  parts.push(rb(3.4, 2.6, 8, 1, 0x3d405b, 0, -10.6, 3));

  parts.push(place(tint(new THREE.TorusGeometry(1.4, 0.35, 6, 12), 0x3d405b), 0, 0, 30.2));
  g.add(new THREE.Mesh(mergeGeos(parts), vc({ roughness: 0.6 })));
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xff5a3a, emissive: 0xff3a2a, emissiveIntensity: 0 });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), lampMat); lamp.position.set(0, 9.2, 0); g.add(lamp);
  night.push({ mat: lampMat, max: 2 });
  // the gondola's windows, warm when it's dark
  const winMat = new THREE.MeshStandardMaterial({ color: 0xbde0fe, emissive: 0xffd08a, emissiveIntensity: 0 });
  const win = new THREE.Mesh(rb(3.6, 0.9, 6.5, 0.4, 0xffffff, 0, -9.6, 3), winMat); g.add(win);
  night.push({ mat: winMat, max: 1.6 });
  group.add(g);
  const envMat = env.material;
  // a slow lazy ellipse over the north waterfront, in front of the window
  updaters.push((dt, t) => {
    const a = t * 0.012 + 1.2;
    g.position.set(bx0 + Math.cos(a) * 800, GROUND + 330 + Math.sin(t * 0.07) * 6, bz0 + Math.sin(a) * 360);
    g.rotation.y = Math.atan2(-Math.sin(a) * 800, Math.cos(a) * 360);
    g.rotation.z = Math.sin(t * 0.3) * 0.02;
  });
  return { envMat };
}

export function buildPlane(ctx: CityCtx) {
  const { group, updaters } = ctx;
  const parts = [
    tint(new THREE.CapsuleGeometry(2, 30, 4, 10).rotateX(Math.PI / 2), 0xfff8ee),
    tint(new THREE.BoxGeometry(34, 0.6, 5).translate(0, -0.6, 1), 0xd8dfe6),
    tint(new THREE.BoxGeometry(12, 0.5, 3).translate(0, 0.6, -15), 0xd8dfe6),
    tint(new THREE.BoxGeometry(0.6, 7, 4.5).translate(0, 3.8, -15.5), 0x457b9d),
    tint(new THREE.BoxGeometry(4.2, 0.4, 30).translate(0, -1.2, 0), 0x457b9d),
  ];
  const plane = new THREE.Mesh(mergeGeos(parts), vc({ roughness: 0.5 }));
  plane.scale.setScalar(1.4);
  const trail = new THREE.Mesh(new THREE.PlaneGeometry(6, 900), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false, fog: false, alphaMap: canvasTexture(16, 128, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#000'); gr.addColorStop(0.75, '#777'); gr.addColorStop(1, '#fff'); c.fillStyle = gr; c.fillRect(0, 0, w, h); const gx = c.createLinearGradient(0, 0, w, 0); gx.addColorStop(0, 'rgba(0,0,0,1)'); gx.addColorStop(0.35, 'rgba(0,0,0,0)'); gx.addColorStop(0.65, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)'); c.fillStyle = gx; c.fillRect(0, 0, w, h); }, { srgb: false }) }));
  trail.rotation.x = -Math.PI / 2; trail.position.z = -470;
  plane.add(trail);
  group.add(plane);
  const trailMat = trail.material;
  // a long straight pass high across the view every few minutes
  updaters.push((dt, t) => {
    const u = ((t + 40) % 150) / 150;
    const a = new THREE.Vector3(-14000, GROUND + 2300, -2000), b = new THREE.Vector3(9000, GROUND + 2000, -9800);
    plane.position.lerpVectors(a, b, u);
    plane.visible = u < 0.97;
    plane.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
  });
  return { trailMat, plane };
}

// Karl the Fog: banks of squashed white billows that pile up on the headlands and spill through
// the Gate under the bridge, drifting east and breathing slowly. A few soft sprites fill them in.
export function buildFog(ctx: CityCtx, quality: Quality, gx: number, gz: number) {
  const { group, updaters, r } = ctx;
  const banks: THREE.Mesh[] = [];
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.78, depthWrite: false, roughness: 1, fog: true });
  const mkBank = (cx: number, cy: number, cz: number, len: number, wid: number, h: number, n: number) => {
    const geos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const u = r.range(-0.5, 0.5), v = r.range(-0.5, 0.5);
      const rad = r.range(0.5, 1) * h;
      geos.push(place(new THREE.SphereGeometry(rad, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), u * len, r.range(-0.2, 0.25) * h, v * wid, 0, r() * 6, 0, r.range(1.4, 2.4), 0.55, r.range(1.2, 1.8)));
    }
    const m = new THREE.Mesh(mergeGeos(geos.map((g) => tint(g, 0xffffff))), mat);
    m.position.set(cx, cy, cz);
    m.userData = { x0: cx, ph: r() * 6, sp: r.range(5, 9) };
    m.userData.noOutline = true;
    group.add(m); banks.push(m);
  };
  const N = quality === 'low' ? 0.5 : 1;
  // under the Golden Gate and out in the strait
  mkBank(gx - 650, SEA + 22, gz, 900, 700, 40, Math.round(40 * N));
  mkBank(gx + 280, SEA + 16, gz - 60, 700, 500, 30, Math.round(26 * N));
  // over the Marin headlands, poured over the ridge
  mkBank(gx - 1100, GROUND + 330, gz - 1300, 1600, 700, 90, Math.round(40 * N));
  mkBank(gx + 1000, GROUND + 260, gz - 1700, 1200, 500, 70, Math.round(26 * N));
  // and creeping in over the Presidio and the western hills
  mkBank(gx - 2400, GROUND + 160, gz + 1500, 1600, 1400, 90, Math.round(40 * N));
  updaters.push((dt, t) => {
    for (const b of banks) {
      const d = b.userData;
      // drift east and back, slowly, so it reads as rolling in and out with the tide
      b.position.x = d.x0 + Math.sin(t * 0.012 + d.ph) * 260 + t * 0;
      const breathe = 1 + Math.sin(t * 0.08 + d.ph) * 0.05;
      b.scale.set(breathe, 1 + Math.sin(t * 0.06 + d.ph * 2) * 0.12, breathe);
    }
  });
  // wisps: soft sprites trailing off the banks
  const tex = radialSprite('rgba(255,255,255,0.8)', 'rgba(255,255,255,0)', 128);
  const wisps: THREE.Sprite[] = [];
  for (let i = 0; i < (quality === 'low' ? 14 : 30); i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: r.range(0.3, 0.55), fog: true }));
    const x = r.range(gx - 1700, gx + 900), z = r.range(gz - 700, gz + 700);
    sp.position.set(x, SEA + r.range(15, 120), z);
    const sc = r.range(300, 700); sp.scale.set(sc, sc * 0.22, 1);
    sp.userData = { x, v: r.range(6, 14) };
    group.add(sp); wisps.push(sp);
  }
  updaters.push((dt) => { for (const w of wisps) { w.position.x += w.userData.v * dt; if (w.position.x > gx + 1200) w.position.x = gx - 1900; } });
  return { mat, sprites: wisps };
}

// A white V of wake behind a boat (local -z is astern).
export function wake(len = 30, wid = 10) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(wid, len), new THREE.MeshBasicMaterial({ map: radialSprite('rgba(255,255,255,0.75)', 'rgba(255,255,255,0)'), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(0, 0.2, -len / 2 + 1);
  return m;
}

void cyl;
