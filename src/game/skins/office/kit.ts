// Geometry kit for the office skins, in Agent Office's idiom: rounded, chunky, vertex-colored pieces
// that get merged into a couple of meshes. Every helper pushes geometry into a sink:
// `sink.m` (matte) or `sink.g` (glossy).

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { place, tint, type Rng } from '../../util.js';

type Color = THREE.ColorRepresentation;

/** Where the helpers put their geometry: matte pieces, and glossy ones. */
export interface Sink {
  m: THREE.BufferGeometry[];
  g: THREE.BufferGeometry[];
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3();
/** Like util's place(), but tilts (rx, rz) happen before the turn about y, so ry is always a yaw. */
export function orient<G extends THREE.BufferGeometry>(geo: G, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): G {
  _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
  geo.applyMatrix4(_m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)));
  return geo;
}

export const shade = (hex: Color, l: number) => new THREE.Color(hex).offsetHSL(0, 0, l).getHex();

/** Rounded box with its base at y, turned ry about its own center. */
export function rbox(w: number, h: number, d: number, color: Color, x = 0, y = 0, z = 0, ry = 0, rad: number | null = null, seg = 2) {
  const radius = rad ?? Math.min(0.05, Math.min(w, h, d) * 0.3);
  const g = new RoundedBoxGeometry(w, h, d, seg, radius);
  place(g, x, y + h / 2, z, 0, ry);
  return tint(g, color);
}

/** Rounded box placed by its center with a full rotation. */
export function rboxAt(w: number, h: number, d: number, color: Color, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, rad: number | null = null, seg = 1) {
  const radius = rad ?? Math.min(0.05, Math.min(w, h, d) * 0.3);
  return orient(tint(new RoundedBoxGeometry(w, h, d, seg, radius), color), x, y, z, rx, ry, rz);
}

export function cylAt(rt: number, rb: number, h: number, color: Color, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, seg = 12) {
  return orient(tint(new THREE.CylinderGeometry(rt, rb, h, seg), color), x, y, z, rx, ry, rz);
}

export function ball(rad: number, color: Color, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, detail: readonly [number, number] = [12, 9]) {
  return place(tint(new THREE.SphereGeometry(rad, detail[0], detail[1]), color), x, y, z, 0, 0, 0, sx, sy, sz);
}

// --- plants ------------------------------------------------------------------

const GREENS = { leaf: 0x5fb760, dark: 0x3f8f45, light: 0x8fd16a };
const BURNT = { leaf: 0x8a5a2a, dark: 0x4a2a16, light: 0xb07a3a };

/** A potted floor plant (monstera, snake plant or ficus), Agent Office style. Returns the top height. */
export function plant(sink: Sink, species: string, x: number, z: number, s: number, fine: boolean, r: Rng) {
  const pot = fine ? 0x8a4a36 : 0xe76f51;
  const c = fine ? BURNT : GREENS;
  sink.m.push(place(tint(new THREE.CylinderGeometry(0.2, 0.15, 0.42, 16), pot), x, 0.21 * s, z, 0, 0, 0, s, s, s));
  sink.m.push(place(tint(new THREE.TorusGeometry(0.2, 0.035, 6, 18), shade(pot, -0.06)), x, 0.42 * s, z, Math.PI / 2, 0, 0, s, s, s));
  sink.m.push(place(tint(new THREE.CircleGeometry(0.19, 16), 0x6b4226), x, 0.405 * s, z, -Math.PI / 2, 0, 0, s, s, s));
  if (species === 'snake') {
    for (let k = 0; k < 7; k++) {
      const a = k / 7 * Math.PI * 2 + r() * 0.5, lean = 0.12 + r() * 0.12, h = (0.7 + r() * 0.45) * s;
      const g = new THREE.ConeGeometry(0.06 * s, h, 4);
      place(g, 0, h / 2, 0, 0, 0, 0, 1, 1, 0.35);
      place(g, x + Math.cos(a) * 0.06 * s, 0.4 * s, z + Math.sin(a) * 0.06 * s, Math.sin(a) * lean, a, -Math.cos(a) * lean);
      sink.m.push(tint(g, k % 2 ? c.dark : c.leaf));
    }
    return 1.1 * s;
  }
  if (species === 'monstera') {
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2 + r() * 0.4, out = (0.22 + r() * 0.12) * s, y = (0.75 + r() * 0.35) * s;
      sink.m.push(cylAt(0.012 * s, 0.015 * s, y - 0.4 * s, c.dark, x + Math.cos(a) * out * 0.5, (0.4 * s + y) / 2, z + Math.sin(a) * out * 0.5, Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4, 5));
      const leaf = new THREE.SphereGeometry(0.2 * s, 10, 6);
      place(leaf, 0, 0, 0, 0, 0, 0, 1, 0.14, 0.75);
      place(leaf, x + Math.cos(a) * out, y, z + Math.sin(a) * out, 0, -a, 0.35 + r() * 0.3);
      sink.m.push(tint(leaf, k % 3 === 0 ? c.light : k % 2 ? c.dark : c.leaf));
    }
    return 1.2 * s;
  }
  // ficus: a trunk and three chunky clumps
  sink.m.push(cylAt(0.03 * s, 0.045 * s, 0.9 * s, fine ? 0x2a1a12 : 0x8a5a3b, x, 0.85 * s, z, 0, 0, 0.05, 6));
  for (const [dx, dy, dz, rad, col] of [[0, 1.35, 0, 0.32, c.leaf], [0.18, 1.08, 0.08, 0.24, c.dark], [-0.16, 1.15, -0.1, 0.24, c.light], [0.02, 1.62, 0.04, 0.2, c.leaf]] as const) {
    sink.m.push(ball(rad * s, col, x + dx * s, dy * s, z + dz * s, 1, 0.9, 1, [10, 8]));
  }
  return 1.8 * s;
}

/** A little succulent in a pot, for desks and sills. */
export function succulent(sink: Sink, x: number, y: number, z: number, fine: boolean, potCol: Color = 0xf7aef8) {
  sink.m.push(cylAt(0.05, 0.04, 0.08, fine ? 0x7a4a36 : potCol, x, y + 0.04, z, 0, 0, 0, 10));
  for (let k = 0; k < 5; k++) {
    const a = k * 1.26;
    sink.m.push(ball(0.028, fine ? 0x6a4a22 : (k % 2 ? 0x7cc46a : 0x9bd88a), x + Math.cos(a) * 0.025, y + 0.1, z + Math.sin(a) * 0.025, 1, 1.4, 1, [7, 5]));
  }
}

// --- furniture -----------------------------------------------------------------

/** An office chair facing +z after turning ry (its seat's front). */
export function chair(sink: Sink, x: number, z: number, ry: number, color: Color, fine: boolean) {
  const frame = fine ? 0x2a2418 : 0x3d405b;
  const fx = (lx: number, lz: number): [number, number] => [x + lx * Math.cos(ry) + lz * Math.sin(ry), z - lx * Math.sin(ry) + lz * Math.cos(ry)];
  sink.g.push(cylAt(0.025, 0.025, 0.36, frame, x, 0.27, z, 0, 0, 0, 8));
  for (let k = 0; k < 5; k++) {
    const a = k * 1.2566 + ry;
    sink.g.push(rboxAt(0.3, 0.035, 0.045, frame, x + Math.cos(a) * 0.14, 0.07, z - Math.sin(a) * 0.14, 0, a, 0, 0.015));
    sink.g.push(ball(0.028, 0x222233, x + Math.cos(a) * 0.28, 0.03, z - Math.sin(a) * 0.28, 1, 1, 1, [6, 5]));
  }
  const [sx, sz] = fx(0, 0.02);
  sink.m.push(rboxAt(0.5, 0.09, 0.48, color, sx, 0.49, sz, 0, ry, 0, 0.04, 2));
  const [bx, bz] = fx(0, -0.23);
  sink.m.push(rboxAt(0.46, 0.5, 0.08, color, bx, 0.86, bz, -0.12, ry, 0, 0.04, 2));
  const [px, pz] = fx(0, -0.27);
  sink.g.push(rboxAt(0.06, 0.3, 0.03, frame, px, 0.6, pz, -0.1, ry, 0, 0.012));
  for (const side of [-1, 1]) {
    const [ax, az] = fx(side * 0.27, 0.02);
    sink.g.push(rboxAt(0.05, 0.03, 0.3, frame, ax, 0.68, az, 0, ry, 0, 0.012));
    const [qx, qz] = fx(side * 0.27, -0.06);
    sink.g.push(rboxAt(0.025, 0.16, 0.025, frame, qx, 0.6, qz, 0, ry, 0, 0.008));
  }
}

/** A mug with a handle toward +x after turning ry. */
export function mug(sink: Sink, x: number, y: number, z: number, color: Color, ry = 0) {
  sink.g.push(cylAt(0.04, 0.036, 0.1, color, x, y + 0.05, z, 0, 0, 0, 12));
  sink.m.push(place(tint(new THREE.CircleGeometry(0.034, 12), 0x6f4518), x, y + 0.09, z, -Math.PI / 2));
  sink.g.push(orient(tint(new THREE.TorusGeometry(0.024, 0.008, 6, 10, Math.PI), color), x + Math.cos(ry) * 0.04, y + 0.05, z - Math.sin(ry) * 0.04, 0, ry, -Math.PI / 2));
}

export function books(sink: Sink, x: number, y: number, z: number, ry: number, r: Rng, fine: boolean) {
  const cols = fine ? [0x6a4a2a, 0x5a3a22, 0x7a5a3a] : [0xe63946, 0x457b9d, 0xf4a261, 0x9bc53d, 0xb388eb];
  let off = -0.08;
  for (let k = 0; k < 4; k++) {
    const t = 0.03 + r() * 0.015, h = 0.17 + r() * 0.06;
    const lx = off + t / 2;
    sink.m.push(rboxAt(t, h, 0.15, r.pick(cols), x + Math.cos(ry) * lx, y + h / 2, z - Math.sin(ry) * lx, 0, ry, k === 3 ? 0.25 : 0, 0.008));
    off += t + (k === 2 ? 0.03 : 0.003);
  }
}

export function deskLamp(sink: Sink, x: number, y: number, z: number, ry: number, color: Color) {
  sink.g.push(cylAt(0.07, 0.08, 0.025, 0x3d405b, x, y + 0.012, z));
  sink.g.push(cylAt(0.01, 0.01, 0.3, 0x3d405b, x, y + 0.16, z, 0, 0, 0.35));
  const hx = x - Math.sin(0.35) * 0.3 * 0.5 - 0.06, hy = y + 0.31;
  sink.g.push(place(tint(new THREE.ConeGeometry(0.07, 0.1, 12, 1, true), color), hx, hy, z, 0, 0, -0.9));
  sink.g.push(ball(0.035, 0xfff3c4, hx - 0.02, hy - 0.03, z, 1, 1, 1, [8, 6]));
}

export function penCup(sink: Sink, x: number, y: number, z: number) {
  sink.g.push(cylAt(0.032, 0.03, 0.09, 0x3d405b, x, y + 0.045, z));
  for (const [dx, dz, c, t] of [[0.01, 0, 0xef476f, 0.15], [-0.012, 0.008, 0x5b8def, -0.12], [0, -0.012, 0xffd166, 0.05]] as const) {
    sink.m.push(cylAt(0.005, 0.005, 0.14, c, x + dx, y + 0.12, z + dz, t, 0, t, 5));
  }
}

export function paperStack(sink: Sink, x: number, y: number, z: number, ry: number, n = 4) {
  for (let k = 0; k < n; k++) sink.m.push(rboxAt(0.22, 0.008, 0.3, k % 2 ? 0xfdfdf8 : 0xf2efe6, x, y + 0.004 + k * 0.009, z, 0, ry + (k % 3 - 1) * 0.06, 0, 0.002));
}

export function photoFrame(sink: Sink, x: number, y: number, z: number, ry: number, color: Color) {
  sink.g.push(rboxAt(0.13, 0.16, 0.015, color, x, y + 0.08, z, -0.2, ry, 0, 0.006));
  sink.m.push(rboxAt(0.1, 0.12, 0.004, 0xbde0fe, x + Math.sin(ry) * 0.009, y + 0.082, z + Math.cos(ry) * 0.009, -0.2, ry, 0, 0.001));
}

// --- outside -------------------------------------------------------------------

/** A chunky parked car pointing along +x after turning ry. Geometry pushed into `list`. */
export function car(list: THREE.BufferGeometry[], x: number, y: number, z: number, ry: number, color: Color, glass: Color = 0xd6f1ff) {
  const at = (lx: number, lz: number): [number, number] => [x + lx * Math.cos(ry) + lz * Math.sin(ry), z - lx * Math.sin(ry) + lz * Math.cos(ry)];
  const [bx, bz] = at(0, 0);
  list.push(rboxAt(4.0, 0.75, 1.8, color, bx, y + 0.65, bz, 0, ry, 0, 0.25, 2));
  const [cx, cz] = at(-0.25, 0);
  list.push(rboxAt(2.1, 0.62, 1.6, glass, cx, y + 1.25, cz, 0, ry, 0, 0.22, 2));
  list.push(rboxAt(1.7, 0.12, 1.62, color, cx, y + 1.56, cz, 0, ry, 0, 0.05, 1));
  for (const [lx, lz] of [[1.25, 0.82], [-1.25, 0.82], [1.25, -0.82], [-1.25, -0.82]]) {
    const [wx, wz] = at(lx, lz);
    list.push(orient(tint(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12), 0x2b2d42), wx, y + 0.36, wz, Math.PI / 2, ry, 0));
  }
}

/** A lollipop tree (round crown) or a pine (stacked cones). */
export function tree(list: THREE.BufferGeometry[], x: number, y: number, z: number, s: number, kind: string, colors: readonly Color[]) {
  if (kind === 'pine') {
    list.push(cylAt(0.18 * s, 0.24 * s, 1.2 * s, 0x8a5a3b, x, y + 0.6 * s, z, 0, 0, 0, 6));
    for (let k = 0; k < 3; k++) list.push(place(tint(new THREE.ConeGeometry((1.3 - k * 0.3) * s, 1.5 * s, 9), colors[k % colors.length]), x, y + (1.6 + k * 0.85) * s, z));
  } else {
    list.push(cylAt(0.16 * s, 0.22 * s, 1.6 * s, 0x8a5a3b, x, y + 0.8 * s, z, 0, 0, 0, 6));
    list.push(ball(1.15 * s, colors[0], x, y + 2.3 * s, z, 1, 0.95, 1, [12, 9]));
    list.push(ball(0.7 * s, colors[1], x + 0.6 * s, y + 1.9 * s, z + 0.3 * s, 1, 1, 1, [10, 8]));
  }
}
