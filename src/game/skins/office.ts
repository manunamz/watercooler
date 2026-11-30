// The average office, and its "this is fine" variant (the same office, calmly on fire).
// Built in Agent Office's idiom (rounded, chunky, pastel, flat toon light); the fire skin keeps
// memory-den's 'this is fine' palette: smoke-browned plaster, sage furniture, a red sky.
// Pieces live in ./office/: kit.ts (geometry), textures.ts (canvas art), outside.ts (the window view).

import * as THREE from 'three';
import { box, merged, place, radialSprite, rng, tint, vc } from '../util.js';
import { buildBonsai } from '../props/bonsai.js';
import { ball, books, chair, cylAt, deskLamp, mug, paperStack, penCup, photoFrame, plant, rbox, rboxAt, shade, succulent, type Sink } from './office/kit.js';
import { buildOutside } from './office/outside.js';
import type { Skin } from '../world.js';
import {
  ROUND, bannerTex, bulletinTex, ceilingTex, clockFace, dangerDialTex, daysTex, exitTex, frameTex, noteTex,
  fabricTex, plankTex, posterTex, rugTex, screenTex, signTex, vendingTex, wainscotTex, wallTex, whiteboardTex,
} from './office/textures.js';

const W = 10.5, D0 = -3.6, D1 = 3.8, H = 2.7; // room: x ±W/2, z from D0 to D1
const XL = -W / 2, XR = W / 2;
const WIN = { y0: 0.9, y1: 2.25, z0: -2.6, z1: 2.4 };

const PAL = {
  office: {
    trim: 0xe8a87c, desk: 0xf7f3ea, deskLeg: 0x3d405b, wood: 0xc98b5a, panel: 0xbde0fe, panelCap: 0x8ecae6,
    chairs: [0xff8a5b, 0x5bc0eb, 0x9bc53d, 0xb388eb, 0xffb400, 0xf7aef8], cab: 0x8ecae6, vend: 0x5bc0eb,
    copier: 0xf7f3ea, door: 0xc98b5a, metal: 0xd8dde6, fridge: 0xfffaf3, ink: 0x2b2d42,
  },
  fine: {
    trim: 0x3a2418, desk: 0x6a7a44, deskLeg: 0x323a1e, wood: 0x6a4a2a, panel: 0x637346, panelCap: 0x424e26,
    chairs: [0x424e26, 0x4a5a2e, 0x424e26, 0x3a4622, 0x4a5a2e, 0x424e26], cab: 0x59683a, vend: 0x4a2a1e,
    copier: 0x8a8070, door: 0x2a1810, metal: 0x6a5a4a, fridge: 0xa8987c, ink: 0x2b2d42,
  },
};

/**
 * Cartoon fire on a camera-facing plane: three licking tongues that sway and stretch, eaten into
 * by rising noise, flame bits that break off the top and shrink away, and hard toon bands from a
 * dark-red rim (it reads as an ink line) through orange and yellow to a white-hot base. Edges are
 * anti-aliased with fwidth so the bands stay crisp at any size. Alpha-blended, not additive, so
 * overlapping flames don't wash out to white.
 */
function flameMaterial() {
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

/** A plane with a canvas texture, facing +z after turning ry. */
function decal(group: THREE.Object3D, tex: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry = 0, opts: THREE.MeshStandardMaterialParameters = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, ...opts }));
  m.position.set(x, y, z); m.rotation.y = ry;
  group.add(m);
  return m;
}

/** What runs each frame; the fire's flames turn toward the camera. */
type Updater = (dt: number, t: number, camera?: THREE.Camera) => void;

export function buildOffice({ fine = false, quality = 'high' }: { fine?: boolean; quality?: string }): Skin {
  const group = new THREE.Group();
  const updaters: Updater[] = [];
  const r = rng(fine ? 77 : 76);
  const P = fine ? PAL.fine : PAL.office;
  const sink: Sink = { m: [], g: [] };
  const S = sink.m, G = sink.g;

  // --- shell ---------------------------------------------------------------
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D1 - D0), new THREE.MeshStandardMaterial({ map: plankTex(fine, [W / 3, (D1 - D0) / 3]), roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = (D0 + D1) / 2; floor.receiveShadow = true;
  group.add(floor);
  // a round rug under the conversation
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.85, 56), new THREE.MeshStandardMaterial({ map: rugTex(fine), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.004, 0.05); rug.receiveShadow = true;
  group.add(rug);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D1 - D0), new THREE.MeshStandardMaterial({ map: ceilingTex(fine, [W / 0.6, (D1 - D0) / 0.6]), roughness: 0.95 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, (D0 + D1) / 2);
  group.add(ceil);

  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex(fine), roughness: 0.9 });
  const wall = (w: number, h: number, x: number, y: number, z: number, ry: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat); m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; group.add(m); };
  wall(W, H, 0, H / 2, D0, 0);
  wall(W, H, 0, H / 2, D1, Math.PI);
  wall(D1 - D0, H, XL, H / 2, (D0 + D1) / 2, Math.PI / 2);
  // right wall, in pieces around the window
  wall(D1 - D0, WIN.y0, XR, WIN.y0 / 2, (D0 + D1) / 2, -Math.PI / 2);
  wall(D1 - D0, H - WIN.y1, XR, (H + WIN.y1) / 2, (D0 + D1) / 2, -Math.PI / 2);
  wall(WIN.z0 - D0, WIN.y1 - WIN.y0, XR, (WIN.y0 + WIN.y1) / 2, (D0 + WIN.z0) / 2, -Math.PI / 2);
  wall(D1 - WIN.z1, WIN.y1 - WIN.y0, XR, (WIN.y0 + WIN.y1) / 2, (WIN.z1 + D1) / 2, -Math.PI / 2);

  // wainscot below a chair rail, a chunky skirting and a crown molding, all in the trim color
  const wains: THREE.BufferGeometry[] = [];
  const wainPlane = (len: number, x: number, z: number, ry: number) => {
    const g = new THREE.PlaneGeometry(len, 0.88);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / 0.9);
    wains.push(place(g, x, 0.44, z, 0, ry));
  };
  const o = 0.012;
  wainPlane(W, 0, D0 + o, 0); wainPlane(W, 0, D1 - o, Math.PI);
  wainPlane(D1 - D0, XL + o, (D0 + D1) / 2, Math.PI / 2); wainPlane(D1 - D0, XR - o, (D0 + D1) / 2, -Math.PI / 2);
  const wtex = wainscotTex(fine); wtex.repeat.set(1, 1);
  group.add(merged(wains, new THREE.MeshStandardMaterial({ map: wtex, roughness: 0.9 }), { cast: false, receive: true }));
  const trim = P.trim, trimDark = shade(P.trim, -0.08);
  const run = (h: number, d: number, y: number, col: THREE.ColorRepresentation) => {
    S.push(rbox(W, h, d, col, 0, y, D0 + d / 2, 0, 0.012, 1), rbox(W, h, d, col, 0, y, D1 - d / 2, 0, 0.012, 1));
    S.push(rbox(d, h, D1 - D0 - 2 * d, col, XL + d / 2, y, (D0 + D1) / 2, 0, 0.012, 1), rbox(d, h, D1 - D0 - 2 * d, col, XR - d / 2, y, (D0 + D1) / 2, 0, 0.012, 1));
  };
  run(0.14, 0.04, 0, trimDark);
  run(0.05, 0.035, 0.87, trim);
  run(0.08, 0.05, H - 0.08, trim);

  // --- window: chunky frame, sill, heater, glass with glints, blinds ---------------
  const frame = fine ? 0x3a2c22 : 0xe8a87c;
  const fx = XR - 0.06;
  S.push(rbox(0.3, 0.05, WIN.z1 - WIN.z0 + 0.5, fine ? 0x4a3a2c : 0xfffaf3, XR - 0.15, WIN.y0 - 0.05, (WIN.z0 + WIN.z1) / 2, 0, 0.02, 2));
  S.push(rbox(0.14, 0.1, WIN.z1 - WIN.z0 + 0.24, frame, fx, WIN.y1 - 0.02, (WIN.z0 + WIN.z1) / 2, 0, 0.03, 2));
  for (const z of [WIN.z0 - 0.04, WIN.z1 + 0.04]) S.push(rbox(0.14, WIN.y1 - WIN.y0, 0.1, frame, fx, WIN.y0, z, 0, 0.03, 2));
  for (let k = 1; k < 4; k++) S.push(rbox(0.1, WIN.y1 - WIN.y0, 0.07, frame, XR - 0.05, WIN.y0, WIN.z0 + k * (WIN.z1 - WIN.z0) / 4, 0, 0.025, 1));
  // the heater under the window, with its grille
  const heat = fine ? 0x59683a : 0xfffaf3;
  S.push(rbox(0.26, 0.55, 4.9, heat, XR - 0.16, 0, -0.1, 0, 0.04, 2));
  for (let z = -2.4; z <= 2.2; z += 0.12) S.push(box(0.01, 0.06, 0.06, shade(heat, -0.15), XR - 0.29, 0.42, z));
  // glass and a couple of cartoon glints per pane
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(WIN.z1 - WIN.z0, WIN.y1 - WIN.y0), new THREE.MeshBasicMaterial({ color: fine ? 0xffb080 : 0xd6f1ff, transparent: true, opacity: 0.12, depthWrite: false }));
  glass.position.set(XR + 0.01, (WIN.y0 + WIN.y1) / 2, (WIN.z0 + WIN.z1) / 2); glass.rotation.y = -Math.PI / 2;
  group.add(glass);
  const glints = [];
  for (let p = 0; p < 4; p++) {
    const zc = WIN.z0 + (p + 0.5) * (WIN.z1 - WIN.z0) / 4;
    glints.push(place(new THREE.PlaneGeometry(0.16, 0.7), XR + 0.004, 1.62, zc - 0.25, 0, -Math.PI / 2, 0.5));
    glints.push(place(new THREE.PlaneGeometry(0.06, 0.5), XR + 0.004, 1.6, zc - 0.03, 0, -Math.PI / 2, 0.5));
  }
  const glintMesh = merged(glints, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: fine ? 0.07 : 0.15, depthWrite: false }), { cast: false, receive: false });
  glintMesh.userData.noOutline = true;
  group.add(glintMesh);

  const panes = 4, slatsPer = 26, paneW = (WIN.z1 - WIN.z0) / panes;
  const slats = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.012, paneW - 0.12), new THREE.MeshStandardMaterial({ color: fine ? 0x7a6a56 : 0xfffaf3, roughness: 0.6 }), panes * slatsPer);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  let si = 0;
  const raisedBy = fine ? [0.85, 0.55, 0.95, 0.7] : [0.7, 0.92, 0.45, 0.82];
  for (let p = 0; p < panes; p++) {
    const raised = raisedBy[p];
    const zc = WIN.z0 + (p + 0.5) * paneW;
    const span = WIN.y1 - WIN.y0 - 0.1;
    S.push(rbox(0.06, 0.05, paneW - 0.1, fine ? 0x5a4a3a : 0xf2e6d6, XR - 0.14, WIN.y1 - 0.07, zc, 0, 0.015, 1));
    for (let k = 0; k < slatsPer; k++) {
      const frac = k / slatsPer;
      const stacked = frac < raised;
      const y = WIN.y1 - 0.09 - (stacked ? frac * 0.12 : raised * 0.12 + (frac - raised) / Math.max(0.01, 1 - raised) * (span - raised * 0.12));
      e.set(0, 0, stacked ? 0.05 : (fine ? 1.1 : 0.8));
      m4.compose(v.set(XR - 0.15, y, zc), q.setFromEuler(e), one);
      slats.setMatrixAt(si++, m4);
    }
    // the pull cord
    S.push(cylAt(0.004, 0.004, 0.5, 0xdddddd, XR - 0.17, WIN.y1 - 0.35, zc + paneW / 2 - 0.12, 0, 0, 0, 4));
  }
  slats.userData.noOutline = true;
  group.add(slats);
  // the sill's things
  succulent(sink, XR - 0.16, 0.91, -2.1, fine, 0xf7aef8);
  succulent(sink, XR - 0.18, 0.91, 0.35, fine, 0xffd166);
  mug(sink, XR - 0.14, 0.91, -0.7, fine ? 0xe8e0cc : 0xef476f, Math.PI / 2);
  paperStack(sink, XR - 0.16, 0.91, 1.05, 0.1, 3);

  const outside = buildOutside({ fine, r, quality, flameMaterial });
  group.add(outside.group);
  updaters.push(outside.update);

  // --- ceiling: troffers (one flickers), vents, a smoke detector ----------------
  const panelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: fine ? 0xffa050 : 0xfff6e8, emissiveIntensity: fine ? 0.55 : 1.0 });
  const badMat = panelMat.clone();
  const panelsOk: THREE.BufferGeometry[] = [], panelsBad: THREE.BufferGeometry[] = [];
  let i = 0;
  for (const x of [-3.6, -1.2, 1.2, 3.6]) for (const z of [-2.4, 0, 2.4]) {
    const bad = i++ === 6;
    if (fine && x === 3.6 && z === 0) continue; // this one fell (see below)
    S.push(rbox(0.7, 0.05, 1.3, fine ? 0x5a3a22 : 0xf2e6d6, x, H - 0.05, z, 0, 0.02, 1));
    (bad ? panelsBad : panelsOk).push(place(new THREE.PlaneGeometry(0.6, 1.2), x, H - 0.052, z, Math.PI / 2));
  }
  group.add(merged(panelsOk, panelMat, { cast: false, receive: false }));
  const badPanel = merged(panelsBad, badMat, { cast: false, receive: false });
  group.add(badPanel);
  for (const [x, z] of [[0, -1.2], [-2.4, 1.2], [2.4, 1.2]]) {
    S.push(rbox(0.5, 0.03, 0.5, fine ? 0x4a2a18 : 0xece4d8, x, H - 0.03, z, 0, 0.01, 1));
    for (let k = -2; k <= 2; k++) S.push(box(0.4, 0.004, 0.03, fine ? 0x2a1408 : 0xc8bca8, x, H - 0.035, z + k * 0.08));
  }
  S.push(cylAt(0.07, 0.07, 0.035, 0xfffaf3, 0.6, H - 0.018, -1.6, 0, 0, 0, 16));
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2020, emissiveIntensity: fine ? 2 : 0.6 }));
  led.position.set(0.63, H - 0.04, -1.6); group.add(led);
  let flick = 4;
  updaters.push((dt, t) => {
    flick -= dt;
    if (!fine) {
      const on = flick > 0.3 || Math.sin(t * 60) > 0;
      badMat.emissiveIntensity = on ? 1.0 : 0.15;
    } else {
      const k = 0.5 + Math.sin(t * 9) * 0.06 + (Math.random() < 0.015 ? -0.35 : 0);
      panelMat.emissiveIntensity = k; badMat.emissiveIntensity = flick > 0.4 ? k : 0.1;
      led.visible = Math.floor(t * 1.2) % 2 === 0;
    }
    if (flick < 0) flick = 5 + Math.random() * 12;
  });
  if (fine) {
    // the troffer that came down, hanging by one end; a ceiling tile dangling beside it
    const hang = new THREE.Group();
    hang.add(new THREE.Mesh(rbox(0.7, 0.05, 1.3, 0x5a3a22, 0, -0.025, -0.65, 0, 0.02, 1), vc({ roughness: 0.8 })));
    hang.add(new THREE.Mesh(place(new THREE.PlaneGeometry(0.6, 1.2), 0, -0.028, -0.65, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0x000000 })));
    hang.position.set(3.6, H - 0.02, 0.65); hang.rotation.x = -0.55;
    group.add(hang);
    S.push(cylAt(0.004, 0.004, 0.7, 0x111111, 3.85, H - 0.33, -0.3, 0, 0, 0, 4));
    const tile = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.015, 0.6), new THREE.MeshStandardMaterial({ map: ceilingTex(true, [1, 1]), roughness: 1 }));
    tile.position.set(-2.95, H - 0.3, 0.2); tile.rotation.set(0.9, 0.2, 0.1); group.add(tile);
    const sootTex = radialSprite('rgba(20,10,4,0.7)', 'rgba(20,10,4,0)');
    for (const [x, z, sc] of [[-4.3, -2.8, 2.2], [3.1, -3.1, 1.8], [4.6, 1.6, 1.8], [-4.2, 2.8, 2], [3.1, 3.3, 1.4]]) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(sc, sc), new THREE.MeshBasicMaterial({ map: sootTex, transparent: true, depthWrite: false }));
      s.rotation.x = Math.PI / 2; s.position.set(x, H - 0.004, z); group.add(s);
    }
  }

  // --- back wall: bulletin board, credenza, poster, signs, jugs, vending -------------
  const board = (w: number, h: number, x: number, y: number, z: number, tex: THREE.Texture, frameCol: THREE.ColorRepresentation, ry = 0) => {
    const dx = Math.sin(ry), dz = Math.cos(ry);
    G.push(rboxAt(w + 0.12, h + 0.12, 0.05, frameCol, x + dx * 0.025, y, z + dz * 0.025, 0, ry, 0, 0.03, 2));
    return decal(group, tex, w, h, x + dx * 0.053, y, z + dz * 0.053, ry);
  };
  board(1.6, 1.07, -1.4, 1.5, D0, bulletinTex(fine), P.wood);
  // pushpin heads stand proud of the cork (the texture draws the rest)
  // credenza with binders, a donut box, a desk fan
  const cz = D0 + 0.27;
  S.push(rbox(1.8, 0.74, 0.45, P.desk, 0.6, 0.02, cz, 0, 0.03, 2));
  S.push(rbox(1.86, 0.045, 0.5, P.wood, 0.6, 0.76, cz + 0.01, 0, 0.018, 1));
  for (const x of [-0.29, 1.49]) S.push(rbox(0.06, 0.03, 0.4, P.deskLeg, x + (x < 0 ? 0.05 : -0.05), 0, cz));
  for (let k = 0; k < 3; k++) {
    const x = 0.6 + (k - 1) * 0.58;
    S.push(rbox(0.54, 0.62, 0.012, shade(P.desk, -0.04), x, 0.08, cz + 0.228, 0, 0.004, 1));
    G.push(ball(0.018, P.deskLeg, x + (k === 2 ? -0.2 : 0.2), 0.52, cz + 0.245));
  }
  const top = 0.805;
  const binderCols = fine ? [0x4a5a2e, 0x6a4a2a, 0x3a4622, 0x7a5a3a, 0x4a5a2e] : [0xef476f, 0x5b8def, 0xffd166, 0x9bc53d, 0xb388eb];
  binderCols.forEach((c, k) => S.push(rboxAt(0.055, 0.3, 0.25, c, -0.12 + k * 0.062, top + 0.15, D0 + 0.2, 0, 0, k === 4 ? -0.18 : 0, 0.01)));
  // the donuts (potluck practice)
  S.push(rbox(0.38, 0.06, 0.3, fine ? 0xc89a7a : 0xffc6ff, 0.62, top, D0 + 0.3, 0, 0.01, 1));
  S.push(rboxAt(0.38, 0.3, 0.012, fine ? 0xb88a6a : 0xffb3f0, 0.62, top + 0.2, D0 + 0.12, -0.28, 0, 0, 0.005));
  for (let k = 0; k < 4; k++) {
    const dc = fine ? [0x3a2010, 0x5a3018, 0x2a1408, 0x4a2814][k] : [0xf7aef8, 0x6f4518, 0xffd166, 0xffffff][k];
    S.push(place(tint(new THREE.TorusGeometry(0.045, 0.024, 8, 14), dc), 0.5 + (k % 2) * 0.12 + (k > 1 ? 0.03 : 0), top + 0.085, D0 + 0.24 + Math.floor(k / 2) * 0.12, Math.PI / 2));
  }
  // desk fan
  G.push(cylAt(0.08, 0.09, 0.03, P.ink, 1.3, top + 0.015, D0 + 0.28), cylAt(0.015, 0.015, 0.22, P.ink, 1.3, top + 0.13, D0 + 0.28, 0, 0, 0, 6));
  G.push(place(tint(new THREE.TorusGeometry(0.11, 0.012, 6, 20), fine ? 0x8a7a60 : 0x8ecae6), 1.3, top + 0.3, D0 + 0.3, 0, 0, 0));
  G.push(cylAt(0.035, 0.035, 0.05, fine ? 0x8a7a60 : 0x8ecae6, 1.3, top + 0.3, D0 + 0.29, Math.PI / 2, 0, 0, 10));
  for (let k = 0; k < 3; k++) G.push(place(tint(new THREE.SphereGeometry(0.06, 8, 4), 0xffffff), 1.3, top + 0.3, D0 + 0.31, 0, 0, k * 2.094, 0.4, 1.4, 0.15));
  succulent(sink, 1.47, top, D0 + 0.3, fine, 0x8ecae6);

  board(0.6, 0.78, 0.15, 1.62, D0, posterTex(fine), P.ink);
  board(0.42, 0.336, 1.08, 1.52, D0, daysTex(fine), fine ? 0x5a3a22 : 0xffffff);

  if (fine) {
    // the banner, hung on two cords and sagging a little
    const bw = 2.9, bh = 0.5, geo = new THREE.PlaneGeometry(bw, bh, 24, 2);
    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) { const u = pos.getX(k) / (bw / 2); pos.setY(k, pos.getY(k) - 0.07 * (1 - u * u)); pos.setZ(k, 0.03 * (1 - u * u)); }
    geo.computeVertexNormals();
    const banner = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: bannerTex(), roughness: 1, side: THREE.DoubleSide }));
    banner.position.set(0.6, 2.37, D0 + 0.04); group.add(banner);
    for (const s of [-1, 1]) {
      S.push(cylAt(0.006, 0.006, 0.16, 0x1a1208, 0.6 + s * (bw / 2 - 0.02), 2.62, D0 + 0.035, 0, 0, s * 0.3, 4));
      G.push(ball(0.018, 0xffb030, 0.6 + s * (bw / 2 + 0.02), 2.68, D0 + 0.02));
    }
  } else {
    board(0.9, 0.26, 0.6, 2.3, D0, signTex('Stay hydrated!', 'Your coworkers care about you', '#5b8def', '#ffffff', ROUND, { w: 700, h: 202 }), 0xffffff);
  }

  // water jug rack: spare jugs on a little steel rack
  const jx = 2.35, jz = D0 + 0.24;
  for (const y of [0.04, 0.5, 0.98]) S.push(rbox(0.72, 0.03, 0.4, P.metal, jx, y, jz, 0, 0.01, 1));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) G.push(box(0.03, 1.01, 0.03, shade(P.metal, -0.15), jx + sx * 0.34, 0, jz + sz * 0.18));
  for (const [x, y, lying] of [[jx - 0.17, 0.07, false], [jx + 0.17, 0.07, false], [jx - 0.15, 0.53, true], [jx + 0.18, 0.53, false]] as [number, number, boolean][]) {
    const jug = fine ? 0xb89a72 : 0x9ad8f5;
    if (lying) { G.push(cylAt(0.13, 0.13, 0.32, jug, x + 0.02, y + 0.13, jz, 0, 0, Math.PI / 2, 14), cylAt(0.04, 0.04, 0.06, 0x5b8def, x - 0.17, y + 0.13, jz, 0, 0, Math.PI / 2, 8)); continue; }
    G.push(cylAt(0.13, 0.13, 0.3, jug, x, y + 0.15, jz, 0, 0, 0, 14), cylAt(0.06, 0.12, 0.08, jug, x, y + 0.34, jz, 0, 0, 0, 12), cylAt(0.04, 0.04, 0.04, 0x5b8def, x, y + 0.4, jz, 0, 0, 0, 8));
  }
  // recycling, and the bin that caught (in the fire skin)
  for (const [x, col, lid] of [[-0.95, fine ? 0x3a4a5a : 0x5b8def, 0x3d405b], [-0.58, fine ? 0x4a5a2e : 0x9bc53d, 0x3d405b], [2.95, fine ? 0x3a3430 : 0x8d99ae, 0x2b2d42]]) {
    S.push(cylAt(0.15, 0.13, 0.44, col, x, 0.22, D0 + 0.25, 0, 0, 0, 16));
    S.push(cylAt(0.16, 0.16, 0.03, lid, x, 0.45, D0 + 0.25, 0, 0, 0, 16));
  }
  S.push(rboxAt(0.18, 0.004, 0.22, 0xfdfdf8, -0.58, 0.48, D0 + 0.22, 0.1, 0.4, 0, 0.002));

  // vending machine
  const vx = 3.75, vz = D0 + 0.42;
  S.push(rbox(0.92, 1.86, 0.76, P.vend, vx, 0.02, vz, 0, 0.07, 2));
  S.push(rbox(0.94, 0.06, 0.78, P.ink, vx, 0, vz, 0, 0.02, 1));
  const front = vz + 0.38;
  G.push(rbox(0.62, 1.34, 0.03, P.ink, vx - 0.1, 0.42, front - 0.005, 0, 0.02, 1));
  const vend = decal(group, vendingTex(fine), 0.56, 1.28, vx - 0.1, 1.09, front + 0.012, 0, { color: 0x111111, emissive: 0xffffff, emissiveIntensity: fine ? 0.35 : 0.85 });
  vend.material.emissiveMap = vend.material.map;
  G.push(rbox(0.56, 0.14, 0.04, P.ink, vx - 0.1, 0.18, front + 0.005, 0, 0.02, 1));
  G.push(rbox(0.16, 0.42, 0.03, 0xe8ecf2, vx + 0.33, 1.05, front, 0, 0.012, 1));
  for (let k = 0; k < 9; k++) G.push(rbox(0.035, 0.03, 0.02, P.ink, vx + 0.29 + (k % 3) * 0.04, 1.32 - Math.floor(k / 3) * 0.05, front + 0.015, 0, 0.006, 1));
  G.push(rbox(0.06, 0.08, 0.02, 0xffd166, vx + 0.33, 1.13, front + 0.015, 0, 0.008, 1));
  const header = decal(group, signTex('SNACKS', null, fine ? '#2a1a10' : '#2b2d42', fine ? '#ffb060' : '#ffd166', ROUND, { w: 512, h: 128 }), 0.7, 0.15, vx, 1.8, front + 0.016, 0, { color: 0x222222, emissive: 0xffffff, emissiveIntensity: fine ? 0.3 : 0.6 });
  header.material.emissiveMap = header.material.map;

  plant(sink, 'ficus', 4.75, -3.1, 1.0, fine, r);

  // clock: real time; crooked in the fire skin
  const clock = new THREE.Group();
  clock.add(new THREE.Mesh(new THREE.CircleGeometry(0.16, 40), new THREE.MeshStandardMaterial({ map: clockFace(fine), roughness: 0.5 })));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 10, 40), new THREE.MeshStandardMaterial({ color: fine ? 0x2a1a10 : 0xff8a5b, roughness: 0.5 }));
  clock.add(rim);
  const back = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 32), new THREE.MeshStandardMaterial({ color: fine ? 0x2a1a10 : 0xff8a5b }));
  back.rotation.x = Math.PI / 2; back.position.z = -0.016; clock.add(back);
  const hand = (len: number, w: number, c: THREE.ColorRepresentation, zz: number) => { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.004), new THREE.MeshStandardMaterial({ color: c })); m.position.y = len / 2 - 0.015; g.add(m); g.position.z = zz; clock.add(g); return g; };
  const hh = hand(0.085, 0.014, 0x2b2d42, 0.006), mh = hand(0.125, 0.009, 0x2b2d42, 0.011), sh = hand(0.135, 0.004, 0xef476f, 0.016);
  const pin = new THREE.Mesh(new THREE.CircleGeometry(0.012, 12), new THREE.MeshStandardMaterial({ color: 0x2b2d42 })); pin.position.z = 0.02; clock.add(pin);
  clock.position.set(2.35, fine ? 2.18 : 1.78, D0 + 0.035);
  if (fine) clock.rotation.z = 0.15;
  group.add(clock);
  updaters.push(() => {
    const d = new Date();
    const s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
    sh.rotation.z = -s / 60 * Math.PI * 2; mh.rotation.z = -m / 60 * Math.PI * 2; hh.rotation.z = -h / 12 * Math.PI * 2;
  });
  if (fine) board(0.6, 0.42, 2.35, 1.5, D0, dangerDialTex(), 0x3a2a1a);

  // --- cubicles (left side) ---------------------------------------------------
  let bonsai: THREE.Group | null = null;
  const screens = [];
  const kinds = fine ? ['sheet', 'fire', 'mail', 'code', 'deck', 'sheet'] : ['sheet', 'code', 'mail', 'deck', 'sheet', 'code'];
  const PN: THREE.BufferGeometry[] = [];
  const pinCols = fine ? [0xf0e0c0, 0xe8f0b0, 0xffd9a0] : [0xfff59a, 0xffc6ff, 0xcaffbf, 0xffffff, 0xffd6a5];
  for (let row = 0; row < 2; row++) for (let c = 0; c < 3; c++) {
    const n = row * 3 + c;
    const x0 = -4.9 + row * 1.7, z0 = -2.9 + c * 1.75;
    // panels with a rounded cap rail
    const pan = (w: number, d: number, x: number, z: number) => { PN.push(rbox(w, 1.22, d, P.panel, x, 0.02, z, 0, 0.025, 1)); S.push(rbox(w + 0.02, 0.05, d + 0.02, P.panelCap, x, 1.22, z, 0, 0.02, 1)); };
    pan(1.5, 0.06, x0 + 0.75, z0);
    pan(0.06, 1.6, x0 + 1.5, z0 + 0.83);
    if (row === 0) pan(0.06, 1.6, x0, z0 + 0.83);
    const posts = [[x0, z0], [x0 + 1.5, z0], [x0 + 1.5, z0 + 1.63]];
    if (row === 0) posts.push([x0, z0 + 1.63]);
    for (const [px, pz] of posts) S.push(rbox(0.09, 1.28, 0.09, P.panelCap, px, 0, pz, 0, 0.03, 1));
    // desk, leg slab, drawer pedestal
    S.push(rbox(1.4, 0.04, 0.7, P.desk, x0 + 0.76, 0.73, z0 + 0.4, 0, 0.015, 1));
    S.push(rbox(0.04, 0.73, 0.6, P.deskLeg, x0 + 0.12, 0, z0 + 0.4, 0, 0.012, 1));
    S.push(rbox(0.42, 0.68, 0.6, shade(P.desk, -0.05), x0 + 1.18, 0.02, z0 + 0.4, 0, 0.025, 1));
    for (let k = 0; k < 3; k++) { G.push(rbox(0.12, 0.018, 0.02, P.deskLeg, x0 + 1.18, 0.6 - k * 0.2, z0 + 0.705, 0, 0.006, 1)); S.push(box(0.4, 0.006, 0.006, shade(P.desk, -0.12), x0 + 1.18, 0.48 - k * 0.2, z0 + 0.7)); }
    // monitor
    const mx = x0 + 0.72, mz = z0 + 0.2;
    G.push(rbox(0.56, 0.36, 0.04, P.ink, mx, 0.84, mz, 0, 0.02, 1));
    G.push(rbox(0.06, 0.08, 0.04, P.ink, mx, 0.77, mz - 0.02, 0, 0.01, 1), rbox(0.22, 0.015, 0.15, P.ink, mx, 0.77, mz - 0.02, 0, 0.007, 1));
    const scr = decal(group, screenTex(kinds[n], 100 + n * 7, fine), 0.5, 0.3, mx, 1.02, mz + 0.022, 0, { color: 0x000000, emissive: 0xffffff, emissiveIntensity: fine ? 0.6 : 0.85 });
    scr.material.emissiveMap = scr.material.map; scr.material.map = null;
    screens.push(scr);
    // a sticky note on the bezel
    S.push(box(0.05, 0.05, 0.003, r.pick(pinCols), mx + 0.24, 1.08, mz + 0.027));
    // keyboard + mouse
    G.push(rbox(0.42, 0.02, 0.14, fine ? 0x8a8070 : 0xe8ecf2, mx, 0.77, z0 + 0.5, 0, 0.008, 1));
    for (let k = 0; k < 3; k++) S.push(box(0.38, 0.003, 0.025, fine ? 0x5a5040 : 0xc8ccd6, mx, 0.79, z0 + 0.46 + k * 0.035));
    G.push(ball(0.03, fine ? 0x8a8070 : 0xe8ecf2, mx + 0.3, 0.775, z0 + 0.52, 0.8, 0.5, 1.2, [8, 6]));
    // things pinned to the panels
    for (const [px, py, w, h] of [[x0 + 0.24, 1.0, 0.18, 0.24], [x0 + 1.24, 1.02, 0.2, 0.16], [x0 + 1.1, 0.96, 0.12, 0.12]]) S.push(box(w, h, 0.004, r.pick(pinCols), px, py - h / 2, z0 + 0.033));
    S.push(box(0.004, 0.26, 0.2, fine ? 0xe8dcc0 : 0xffffff, x0 + 1.5 - 0.033, 0.88, z0 + 0.9), box(0.005, 0.06, 0.2, fine ? 0xa82a1e : 0xef476f, x0 + 1.5 - 0.035, 1.08, z0 + 0.9));
    // desk clutter, a different mix per desk
    const dy = 0.77;
    const picks = [['mug', 'bonsai', 'succ'], ['lamp', 'paper', 'mug'], ['photo', 'pens', 'succ'], ['books', 'mug', 'paper'], ['lamp', 'photo', 'pens'], ['succ', 'paper', 'mug']][n];
    const slots = [[x0 + 0.26, z0 + 0.25], [x0 + 1.2, z0 + 0.25], [x0 + 1.25, z0 + 0.55]];
    picks.forEach((p, k) => {
      const [sx, sz] = slots[k];
      if (p === 'mug') mug(sink, sx, dy, sz, r.pick(fine ? [0xe8e0cc, 0xd8c8a8] : [0xef476f, 0x5bc0eb, 0xffd166, 0xffffff]), r() * 3);
      else if (p === 'books') books(sink, sx, dy, sz, 0.1, r, fine);
      else if (p === 'succ') succulent(sink, sx, dy, sz, fine, r.pick([0xf7aef8, 0xffd166, 0x8ecae6]));
      else if (p === 'lamp') deskLamp(sink, sx, dy, sz, 0, fine ? 0x6a7a44 : r.pick([0xff8a5b, 0xffd166, 0x5bc0eb]));
      else if (p === 'paper') paperStack(sink, sx, dy, sz, r.range(-0.3, 0.3), 3);
      else if (p === 'pens') penCup(sink, sx, dy, sz);
      // in the farthest cube, a bonsai just tall enough to peek over the partition (and a link out)
      else if (p === 'bonsai') { bonsai = buildBonsai(sx, dy, sz, { scale: 1.55, charred: fine }); bonsai.rotation.y = -0.6; group.add(bonsai); }
      else photoFrame(sink, sx, dy, sz, -0.3, fine ? 0x5a3a22 : 0xc98b5a);
    });
    // chair, pushed back at a slightly different angle each
    chair(sink, x0 + 0.72 + r.range(-0.12, 0.12), z0 + 1.08 + r.range(-0.04, 0.12), Math.PI + r.range(-0.5, 0.5), P.chairs[n], fine);
  }

  group.add(merged(PN, new THREE.MeshStandardMaterial({ vertexColors: true, map: fabricTex(fine), roughness: 1 })));

  // --- left wall: framed pictures, fire extinguisher ------------------------------
  ([['eotm', -2.3], ['cert', -0.55], ['team', 1.2]] as [string, number][]).forEach(([k, z]) => board(0.42, 0.33, XL, 1.8, z, frameTex(k, fine), fine ? 0x3a2418 : [0xc98b5a, 0x2b2d42, 0xffffff][['eotm', 'cert', 'team'].indexOf(k)], Math.PI / 2));
  const ex = XL + 0.12, ez = 3.0;
  S.push(rbox(0.04, 0.5, 0.3, 0xef476f, XL + 0.02, 0.55, ez));
  G.push(cylAt(0.07, 0.07, 0.36, 0xe63946, ex, 0.75, ez, 0, 0, 0, 14), cylAt(0.03, 0.05, 0.06, 0x2b2d42, ex, 0.96, ez, 0, 0, 0, 8));
  G.push(rboxAt(0.02, 0.1, 0.1, 0x2b2d42, ex + 0.02, 1.0, ez + 0.05, 0, 0, 0.3, 0.008));
  decal(group, noteTex(fine ? ['IN CASE', 'OF FIRE'] : ['FIRE', 'EXT.'], fine ? '#fff176' : '#ffffff'), 0.2, 0.2, XL + 0.045, 1.22, ez, Math.PI / 2);

  // --- front wall (behind the player): copier, whiteboard, door, kitchenette ---------
  const cpx = -3.6, cpz = D1 - 0.36;
  S.push(rbox(0.8, 0.9, 0.62, P.copier, cpx, 0.04, cpz, 0, 0.05, 2));
  S.push(rbox(0.8, 0.05, 0.62, P.ink, cpx, 0, cpz, 0, 0.02, 1));
  for (let k = 0; k < 3; k++) { S.push(box(0.74, 0.006, 0.005, shade(P.copier, -0.15), cpx, 0.3 + k * 0.2, cpz - 0.311)); G.push(rbox(0.2, 0.025, 0.02, P.ink, cpx, 0.2 + k * 0.2, cpz - 0.315, 0, 0.008, 1)); }
  S.push(rbox(0.82, 0.12, 0.64, P.ink, cpx, 0.94, cpz, 0, 0.03, 1));
  S.push(rboxAt(0.26, 0.04, 0.16, P.ink, cpx + 0.22, 1.1, cpz - 0.25, 0.4, 0, 0, 0.01));
  for (let k = 0; k < 3; k++) G.push(ball(0.012, [0x9bc53d, 0xffd166, 0xef476f][k], cpx + 0.14 + k * 0.05, 1.12, cpz - 0.31, 1, 1, 1, [6, 4]));
  G.push(rboxAt(0.3, 0.02, 0.24, shade(P.copier, -0.08), cpx + 0.5, 0.75, cpz, 0, 0, -0.15, 0.008));
  paperStack(sink, cpx + 0.5, 0.78, cpz, 0, 2);
  const note = decal(group, noteTex(['OUT OF', 'ORDER']), 0.14, 0.14, cpx - 0.1, 0.72, cpz - 0.315, Math.PI);
  note.rotation.z = 0.08;
  plant(sink, 'monstera', -4.75, D1 - 0.42, 1.0, fine, r);

  board(1.6, 1.0, -1.0, 1.5, D1, whiteboardTex(fine), P.metal, Math.PI);
  G.push(rbox(1.4, 0.03, 0.08, P.metal, -1.0, 0.92, D1 - 0.06, 0, 0.01, 1));
  [0x2b2d42, 0xef476f, 0x5b8def].forEach((c, k) => G.push(cylAt(0.01, 0.01, 0.11, c, -1.4 + k * 0.08, 0.965, D1 - 0.06, 0, 0, Math.PI / 2, 6)));

  // door, with its frame and the exit sign above
  const dx = 1.8;
  S.push(rbox(0.95, 2.08, 0.05, P.door, dx, 0, D1 - 0.03, 0, 0.02, 1));
  S.push(rbox(0.6, 0.008, 0.008, shade(P.door, -0.1), dx, 0.9, D1 - 0.058));
  S.push(rbox(0.85, 0.14, 0.012, P.metal, dx, 0.05, D1 - 0.06, 0, 0.004, 1));
  for (const s of [-1, 1]) S.push(rbox(0.08, 2.16, 0.07, P.trim, dx + s * 0.515, 0, D1 - 0.035, 0, 0.02, 1));
  S.push(rbox(1.11, 0.08, 0.07, P.trim, dx, 2.12, D1 - 0.035, 0, 0.02, 1));
  G.push(ball(0.035, fine ? 0xff8a30 : 0xffd166, dx - 0.36, 1.0, D1 - 0.08), cylAt(0.012, 0.012, 0.05, fine ? 0xff8a30 : 0xffd166, dx - 0.36, 1.0, D1 - 0.06, Math.PI / 2));
  const exit = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.15, 0.05), new THREE.MeshStandardMaterial({ color: 0x0a3a1a, emissive: 0x33ff77, emissiveIntensity: 1.1, emissiveMap: exitTex() }));
  exit.position.set(dx, 2.4, D1 - 0.03); exit.rotation.y = Math.PI; group.add(exit);
  plant(sink, 'snake', 0.75, D1 - 0.32, 0.95, fine, r);

  // kitchenette: base and wall cabinets, a microwave, a coffee maker, a fridge
  const kx = 3.45, kz = D1 - 0.32;
  S.push(rbox(1.6, 0.84, 0.6, P.cab, kx, 0.02, kz, 0, 0.03, 2));
  S.push(rbox(1.66, 0.05, 0.64, fine ? 0x8a8070 : 0xfffaf3, kx, 0.86, kz - 0.01, 0, 0.02, 1));
  S.push(rbox(1.6, 0.6, 0.34, P.cab, kx, 1.6, D1 - 0.17, 0, 0.03, 2));
  for (let k = 0; k < 4; k++) {
    const x = kx - 0.6 + k * 0.4;
    S.push(rbox(0.36, 0.66, 0.012, shade(P.cab, 0.06), x, 0.12, kz - 0.303, 0, 0.005, 1));
    S.push(rbox(0.36, 0.52, 0.012, shade(P.cab, 0.06), x, 1.64, D1 - 0.343, 0, 0.005, 1));
    G.push(rbox(0.02, 0.1, 0.02, P.ink, x + (k % 2 ? -0.14 : 0.14), 0.62, kz - 0.315, 0, 0.006, 1), rbox(0.02, 0.1, 0.02, P.ink, x + (k % 2 ? -0.14 : 0.14), 1.7, D1 - 0.355, 0, 0.006, 1));
  }
  const kt = 0.91;
  G.push(rbox(0.5, 0.3, 0.36, fine ? 0x6a6050 : 0xffffff, kx - 0.45, kt, kz, 0, 0.03, 1));
  G.push(rbox(0.32, 0.2, 0.01, P.ink, kx - 0.5, kt + 0.05, kz - 0.18, 0, 0.01, 1));
  for (let k = 0; k < 3; k++) G.push(rbox(0.06, 0.025, 0.01, k ? 0x8d99ae : 0x9bc53d, kx - 0.27, kt + 0.22 - k * 0.05, kz - 0.18, 0, 0.005, 1));
  G.push(rbox(0.22, 0.36, 0.24, P.ink, kx + 0.15, kt, kz + 0.04, 0, 0.03, 1));
  G.push(cylAt(0.07, 0.08, 0.13, fine ? 0x3a2010 : 0x6f4518, kx + 0.15, kt + 0.08, kz - 0.06, 0, 0, 0, 12));
  mug(sink, kx + 0.38, kt, kz - 0.12, fine ? 0xe8e0cc : 0xffd166, 0.5);
  mug(sink, kx + 0.5, kt, kz + 0.02, fine ? 0xd8c8a8 : 0x5bc0eb, 2);
  G.push(cylAt(0.06, 0.06, 0.24, 0xfffaf3, kx + 0.68, kt + 0.14, kz + 0.1, 0, 0, Math.PI / 2, 12), cylAt(0.008, 0.008, 0.3, P.metal, kx + 0.68, kt + 0.14, kz + 0.1, 0, 0, Math.PI / 2, 6));
  // fridge, with magnets and a note
  const frx = 4.68, frz = D1 - 0.35;
  S.push(rbox(0.72, 1.82, 0.66, P.fridge, frx, 0.02, frz, 0, 0.06, 2));
  S.push(box(0.7, 0.008, 0.008, shade(P.fridge, -0.12), frx, 1.25, frz - 0.33));
  G.push(rbox(0.03, 0.4, 0.04, P.metal, frx + 0.28, 1.35, frz - 0.35, 0, 0.012, 1), rbox(0.03, 0.4, 0.04, P.metal, frx + 0.28, 0.7, frz - 0.35, 0, 0.012, 1));
  for (const [x, y, c] of [[-0.15, 1.6, 0xef476f], [0.05, 1.5, 0xffd166], [-0.1, 0.9, 0x5bc0eb]]) G.push(ball(0.02, c, frx + x, y, frz - 0.335, 1, 1, 0.5, [6, 4]));
  S.push(box(0.16, 0.2, 0.003, fine ? 0xf0e0c0 : 0xffffff, frx - 0.05, 1.38, frz - 0.332));

  // a little table by the window
  const tx = 3.85, tz = -0.75;
  S.push(cylAt(0.42, 0.42, 0.045, fine ? 0x6a7a44 : P.wood, tx, 0.74, tz, 0, 0, 0, 28));
  S.push(cylAt(0.04, 0.04, 0.7, P.deskLeg, tx, 0.37, tz, 0, 0, 0, 10), cylAt(0.24, 0.26, 0.03, P.deskLeg, tx, 0.015, tz, 0, 0, 0, 20));
  for (const [a, col] of [[0, fine ? 0x59683a : 0x9bc53d], [Math.PI, fine ? 0x424e26 : 0xffb400]]) {
    const x = tx + Math.cos(a) * 0.62, z = tz;
    S.push(rbox(0.4, 0.05, 0.4, col, x, 0.44, z, 0, 0.03, 2));
    S.push(rboxAt(0.04, 0.42, 0.38, col, x + Math.cos(a) * 0.19, 0.72, z, 0, 0, Math.cos(a) * 0.1, 0.02));
    for (const [ddx, ddz] of [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]]) G.push(cylAt(0.014, 0.014, 0.44, P.deskLeg, x + ddx, 0.22, z + ddz, 0, 0, 0, 6));
  }
  mug(sink, tx - 0.1, 0.765, tz - 0.05, fine ? 0xf0e8d8 : 0xffffff, 1);
  S.push(rboxAt(0.26, 0.012, 0.18, 0xe8e0cc, tx + 0.12, 0.772, tz + 0.08, 0, 0.3, 0, 0.003));

  // --- merge statics ----------------------------------------------------------------
  group.add(merged(S, vc({ roughness: 0.8 })));
  group.add(merged(G, vc({ roughness: 0.35 })));

  // --- light ------------------------------------------------------------------------
  const lights = new THREE.Group();
  group.add(lights);
  // Agent Office's rig: warm sky, tan ground bounce, a little flat ambient, one sun through the window
  lights.add(new THREE.HemisphereLight(fine ? 0xffb070 : 0xfff5e6, fine ? 0x5a2410 : 0xc9a27a, fine ? 1.0 : 1.5));
  lights.add(new THREE.AmbientLight(fine ? 0xffd0a0 : 0xffffff, fine ? 0.35 : 0.5));
  const sun = new THREE.DirectionalLight(fine ? 0xff8a4a : 0xfff1d6, fine ? 1.3 : 2.0);
  sun.position.set(9, 6, -2); sun.target.position.set(0, 0, 0);
  sun.castShadow = quality !== 'low';
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  lights.add(sun, sun.target);
  const key = new THREE.PointLight(fine ? 0xffa050 : 0xfff4e6, fine ? 1.6 : 1.0, 6, 1.5);
  key.position.set(0, 2.1, 0.4);
  key.castShadow = quality === 'high';
  key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.002;
  lights.add(key);

  // --- the fire -------------------------------------------------------------------
  if (fine) {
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

  return {
    group,
    // props that open a page when clicked
    links: bonsai ? [bonsai] : [],
    fog: fine ? new THREE.FogExp2(0x3a1608, 0.03) : null,
    background: fine ? 0x3a1608 : 0xbfe3ff,
    envIntensity: fine ? 0.35 : 0.55,
    exposure: 1.0,
    cup: fine ? 'mug' : 'paper',
    ambience: fine ? 'fire' : 'office',
    flavor: fine
      ? 'The office is visibly on fire: flames on the desks (one has a bonsai going up like a torch), the copier, the microwave and the window blinds, smoke under the ceiling, embers drifting past, a red sky outside. A banner on the wall says EVERYTHING IS FINE and the sign reads 0 days since the last fire. Everyone, including you, is calmly ignoring it. Mention it only in passing and in a calm, unbothered way, the way people do. Everything is fine.'
      : 'It’s a regular weekday in an ordinary mid-size office: maple floors, a round rug by the water cooler, cubicles (someone keeps a bonsai on their desk), one flickering fluorescent light, a bulletin board with a potluck sign-up, donuts on the credenza, a vending machine, an out-of-order copier, a little kitchenette, and a window onto the parking lot.',
    update(dt: number, t: number, camera?: THREE.Camera) { for (const u of updaters) u(dt, t, camera); },
  };
}
