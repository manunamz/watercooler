// The fire skin's fires: flames on the desks, the copier, the board and the blinds, the glow and
// the light they throw, soot, smoke under the ceiling and embers drifting up.

import * as THREE from 'three';
import { radialSprite, type Rng } from '../util';
import { D0, D1, H, WIN, XL, XR } from './plan';

/** What runs each frame; the fire's flames turn toward the camera. */
export type Updater = (dt: number, t: number, camera?: THREE.Camera) => void;

/**
 * Cartoon fire on a camera-facing plane: three licking tongues that sway and stretch, eaten into
 * by rising noise, flame bits that break off the top and shrink away, and hard toon bands from a
 * dark-red rim (it reads as an ink line) through orange and yellow to a white-hot base. Edges are
 * anti-aliased with fwidth so the bands stay crisp at any size. Alpha-blended, not additive, so
 * overlapping flames don't wash out to white.
 */
export function flameMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { time: { value: 0 }, seed: { value: Math.random() * 10 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float time, seed; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*n(p); p*=2.07; a*=0.5; } return v; }
      // a band edge, anti-aliased over one pixel
      float band(float s, float at){ float w = fwidth(s) * 0.9; return smoothstep(at - w, at + w, s); }
      void main(){
        float t = time + seed * 7.0;
        float y = vUv.y;
        // sway: more at the top, like a flame in a draft
        float x = (vUv.x - 0.5) * 2.0;
        x += (n(vec2(y * 2.6 - t * 1.9, seed)) - 0.5) * 0.55 * y;
        // three tongues, the middle one tallest, each stretching on its own beat
        float top = 0.0;
        for (int i = 0; i < 3; i++) {
          float fi = float(i);
          float cx = (fi - 1.0) * 0.42 + sin(t * 1.7 + fi * 2.3) * 0.07;
          float tall = (i == 1 ? 0.78 : 0.5) + 0.13 * sin(t * (3.1 + fi * 0.9) + fi * 4.0) + 0.06 * sin(t * 7.3 + fi);
          float hw = i == 1 ? 0.62 : 0.42;
          float d = clamp(abs(x - cx) / hw, 0.0, 1.0);
          top = max(top, tall * (1.0 - d * d));
        }
        // flames lick upward: noise rising through the shape eats notches out of it
        // (only near the edges: holes inside the body read as bubbles)
        float s0 = top - y;
        float eat = (fbm(vec2(x * 2.4, y * 3.2 - t * 2.6)) - 0.5) * 0.34 * smoothstep(0.1, 0.9, y) * smoothstep(0.3, 0.0, s0 / max(top, 0.05));
        float s = s0 + eat;
        // a rounded base the tongues rise out of, instead of a straight cut
        s = min(s, y * 2.2 + 0.2 - x * x * 0.55);
        float rel = s / max(top, 0.05);
        float bit = 0.0;
        // flame bits breaking off the top and shrinking as they rise
        for (int i = 0; i < 3; i++) {
          float fi = float(i);
          float k = fract(t * 0.55 + fi * 0.37 + seed);
          vec2 c = vec2((fi - 1.0) * 0.35 + sin(t + fi * 3.0) * 0.12, 0.62 + k * 0.42);
          float r = 0.085 * (1.0 - k) * (0.7 + 0.3 * h(vec2(fi, floor(t * 0.55 + fi * 0.37 + seed))));
          float sb = r - length(vec2((vUv.x - 0.5) * 2.0, y) - c) * 1.0;
          if (sb > s) { s = sb; rel = 0.3 + sb * 3.0; bit = 1.0; }
        }
        float a = band(s, 0.0);
        if (a <= 0.001) discard;
        vec3 rim = vec3(0.55, 0.09, 0.04), outer = vec3(0.95, 0.30, 0.07), mid = vec3(1.0, 0.58, 0.12), core = vec3(1.0, 0.86, 0.36), hot = vec3(1.0, 0.98, 0.84);
        vec3 col = rim;
        col = mix(col, outer, max(bit, band(s, 0.022)));
        col = mix(col, mid, band(rel, 0.3));
        col = mix(col, core, band(rel, 0.56));
        col = mix(col, hot, band(rel - y * 0.6 - abs(x) * 0.5, 0.6));
        gl_FragColor = vec4(col, a);
      }`,
  });
}

/** What the fire is set in: the office being built. */
interface FireCtx {
  group: THREE.Group;
  lights: THREE.Group;
  /** The room's key light, which flickers with the fire. */
  key: THREE.PointLight;
  updaters: Updater[];
  r: Rng;
  quality: string;
}

/** Sets the office on fire (calmly). */
export function setFire({ group, lights, key, updaters, r, quality }: FireCtx) {
  const flames: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  const fireLights: THREE.PointLight[] = [];
  // [x, base y, z, width, height]: fires on things, which turn to face you
  const spots = [
    [-4.25, 0.77, -2.55, 0.8, 0.85], [-2.5, 0.77, -0.8, 0.55, 0.6], [-3.72, 1.0, -2.65, 0.38, 0.55], [-4.85, 0, 2.5, 0.9, 1.1], [-3.6, 1.06, D1 - 0.4, 0.6, 0.6],
    [2.95, 0.46, D0 + 0.3, 0.5, 0.6], [3.75, 1.88, D0 + 0.42, 0.5, 0.5],
    [3.0, 1.22, D1 - 0.35, 0.4, 0.45], [0.75, 0.55, D1 - 0.35, 0.55, 0.8],
  ];
  // fires climbing a wall: flat against the surface they're burning, with soot above.
  // [x, base y, z, width, height, normal x, normal z, scorch?]
  const wallFires: [number, number, number, number, number, number, number, boolean][] = [
    [-1.95, 1.18, D0 + 0.075, 0.75, 0.95, 0, 1, true], // the bulletin board's notes
    [-1.45, 1.5, D0 + 0.075, 0.45, 0.6, 0, 1, false],
    [XR - 0.13, WIN.y0 + 0.02, -1.55, 0.85, 0.95, -1, 0, false], // the blinds
  ];
  const glowTex = radialSprite('rgba(255,150,60,0.55)', 'rgba(255,110,30,0)');
  const sootTex = radialSprite('rgba(22,10,4,0.8)', 'rgba(22,10,4,0)');
  const glows: (THREE.Sprite | THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>)[] = [];
  // the nearest wall to a point: how far off it the point is, and its inward normal
  const nearestWall = (x: number, z: number) => [[x - XL, 1, 0], [XR - x, -1, 0], [z - D0, 0, 1], [D1 - z, 0, -1]].sort((a, b) => a[0] - b[0])[0];
  // a glow round a fire: a sprite that faces you, kept small enough near a wall that it can't
  // tip into it (that clips it along a hard line), plus the light it throws on the wall itself
  const addGlow = (x: number, y: number, z: number, size: number) => {
    const [dist, nx, nz] = nearestWall(x, z);
    const ph = r() * 10;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.position.set(x, y, z);
    Object.assign(glow.userData, { base: Math.min(size, dist * 1.9), ph });
    glow.renderOrder = 4;
    group.add(glow); glows.push(glow);
    if (dist < 0.8) {
      const splash = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      splash.position.set(x - nx * (dist - 0.012), y, z - nz * (dist - 0.012));
      splash.rotation.y = Math.atan2(nx, nz);
      Object.assign(splash.userData, { base: size * 1.15, ph });
      splash.renderOrder = 3;
      group.add(splash); glows.push(splash);
    }
  };
  for (const [x, y, z, w, h] of spots) {
    addGlow(x, y + h * 0.45, z, Math.max(w, h) * 2.6);
    const [dist, nx, nz] = nearestWall(x, z);
    for (let k = 0; k < 3; k++) {
      const fw = w * (0.7 + k * 0.2);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(fw, h * (0.9 + k * 0.25)), flameMaterial());
      m.position.set(x + (k - 1) * w * 0.25 * Math.abs(nz), y + h * (0.45 + k * 0.1), z + (k - 1) * w * 0.25 * Math.abs(nx));
      // a flame may turn toward you only as far as it can without its edge going into the wall
      m.userData.face = { wallYaw: Math.atan2(nx, nz), max: Math.asin(Math.min(1, Math.max(0, (dist - 0.03) / (fw / 2)))) };
      m.renderOrder = 5;
      group.add(m); flames.push(m);
    }
  }
  for (const [x, y, z, w, h, nx, nz, scorch] of wallFires) {
    const yaw = Math.atan2(nx, nz);
    addGlow(x + nx * 0.15, y + h * 0.5, z + nz * 0.15, Math.max(w, h) * 2.4);
    // one flat on the surface, two fanned a little out from it for depth
    for (const [k, turn, out] of [[0, 0, 0], [1, 0.45, 0.07], [2, -0.45, 0.07]]) {
      const fw = w * (k ? 0.62 : 1), fh = h * (k ? 0.8 : 1);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), flameMaterial());
      const side = k === 0 ? 0 : (k === 1 ? -1 : 1) * w * 0.22;
      m.position.set(x + nx * out + (nz ? side : 0), y + fh / 2, z + nz * out + (nx ? side : 0));
      m.rotation.y = yaw + turn;
      m.renderOrder = 5;
      group.add(m); flames.push(m);
    }
    if (scorch) {
      // soot up the wall behind, and char on the thing that's burning
      const [dist] = nearestWall(x, z);
      for (const [sw, sh, sy, back] of [[w * 1.7, (H - y) * 1.15, y + (H - y) * 0.62, dist - 0.006], [w * 1.2, h * 0.9, y + h * 0.35, 0.018]]) {
        const soot = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: sootTex, transparent: true, depthWrite: false }));
        soot.position.set(x - nx * back, sy, z - nz * back);
        soot.rotation.y = yaw;
        group.add(soot);
      }
    }
  }
  for (const [x, y, z] of [[-4.2, 1.1, -2.3], [2.85, 0.95, -2.95], [4.8, 1.3, -1.5], [-3.8, 1.2, 3.0], [1.0, 1.0, 3.2]]) {
    const l = new THREE.PointLight(0xff7a20, 3, 6, 1.7); l.position.set(x, y, z); lights.add(l); fireLights.push(l);
  }
  // smoke under the ceiling
  const smokeTex = radialSprite('rgba(46,26,16,0.55)', 'rgba(46,26,16,0)');
  const smoke: THREE.Sprite[] = [];
  for (let k = 0; k < (quality === 'low' ? 24 : 44); k++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.45 + r() * 0.3 }));
    s.position.set(r.range(-5, 5), r.range(2.2, 2.6), r.range(-3.4, 3.6));
    const sc = r.range(1.4, 2.8); s.scale.set(sc, sc * 0.55, 1);
    s.userData.v = r.range(0.05, 0.15) * (r() < 0.5 ? -1 : 1);
    group.add(s); smoke.push(s);
  }
  // embers
  const N = quality === 'low' ? 120 : 260;
  const pos = new Float32Array(N * 3), vel = new Float32Array(N);
  const emberFrom: number[][] = [...spots, ...wallFires] as number[][];
  for (let k = 0; k < N; k++) { const sp = emberFrom[k % emberFrom.length]; pos[k * 3] = sp[0] + r.range(-0.3, 0.3); pos[k * 3 + 1] = sp[1] + r() * 2; pos[k * 3 + 2] = sp[2] + r.range(-0.25, 0.25); vel[k] = r.range(0.2, 0.6); }
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xffa040, size: 0.028, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  group.add(embers);
  updaters.push((dt, t, camera) => {
    for (const f of flames) {
      f.material.uniforms.time.value = t;
      const face = f.userData.face as { wallYaw: number; max: number } | undefined;
      if (camera && face) {
        // turn toward the camera, but no further from the wall's normal than face.max
        let d = Math.atan2(camera.position.x - f.position.x, camera.position.z - f.position.z) - face.wallYaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        f.rotation.y = face.wallYaw + Math.max(-face.max, Math.min(face.max, d));
      }
    }
    for (const g of glows) { const f = 1 + Math.sin(t * 11 + g.userData.ph) * 0.06 + Math.sin(t * 5.3 + g.userData.ph * 2) * 0.05; g.scale.set(g.userData.base * f, g.userData.base * f, 1); g.material.opacity = 0.75 + (f - 1) * 2; }
    fireLights.forEach((l, k) => { l.intensity = 3 + Math.sin(t * 13 + k) * 0.6 + Math.sin(t * 7.3 + k * 3) * 0.5 + Math.random() * 0.3; });
    key.intensity = 1.6 + Math.sin(t * 8) * 0.15;
    for (const s of smoke) { s.position.x += s.userData.v * dt; if (s.position.x > 5.5) s.position.x = -5.5; if (s.position.x < -5.5) s.position.x = 5.5; s.material.rotation += dt * 0.03; }
    for (let k = 0; k < N; k++) {
      pos[k * 3 + 1] += vel[k] * dt; pos[k * 3] += Math.sin(t * 2 + k) * dt * 0.1;
      if (pos[k * 3 + 1] > H - 0.05) { const sp = emberFrom[k % emberFrom.length]; pos[k * 3] = sp[0] + (Math.random() - 0.5) * 0.6; pos[k * 3 + 1] = sp[1]; pos[k * 3 + 2] = sp[2] + (Math.random() - 0.5) * 0.5; }
    }
    eg.attributes.position.needsUpdate = true;
  });
}
