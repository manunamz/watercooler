// Small shared building blocks for the SF skin: rounded boxes, geometry helpers, instancing.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Quality } from '../../../shared/types.js';
import { place, tint, type Rng } from '../../util.js';

/** Runs every frame with the frame's delta and the skin's clock, in seconds. */
export type Updater = (dt: number, t: number) => void;
/** A material that glows after dark, up to `max` emissive intensity at full night. */
export interface NightLight { mat: THREE.MeshStandardMaterial | THREE.MeshToonMaterial; max: number }
export type { Rng };
/** What every part of the city is built with: where it goes, what moves it, what lights up at night. */
export interface CityCtx { group: THREE.Group; updaters: Updater[]; night: NightLight[]; quality: Quality; r: Rng }
/** An instance for `instanced`: [x, y, z, ry, sx, sy, sz, color]; the tail is optional. */
export type Inst = [number, number, number, number?, number?, number?, number?, THREE.ColorRepresentation?];
/** A point or a direction, [x, y, z], or a uv, [u, v]; a color as [r, g, b]. */
export type Vec = readonly number[];
/** A footprint or a polyline in city space: [x, z] points. */
export type Ring = [number, number][];

// rounded box, base at y: rb(w,h,d, r, color, x,y,z, ry)
export function rb(w: number, h: number, d: number, r: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, ry = 0, seg = 2) {
  const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
  place(g, x, y + h / 2, z, 0, ry);
  return tint(g, color);
}

// a rounded box placed around its center with any rotation
export function rbc(w: number, h: number, d: number, r: number, color: THREE.ColorRepresentation, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, seg = 2) {
  const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
  place(g, x, y, z, rx, ry, rz);
  return tint(g, color);
}

// a box between two points (a beam), thickness t
export function beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, t: number, color: THREE.ColorRepresentation) {
  const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz);
  const len = a.distanceTo(b);
  const g = new THREE.BoxGeometry(t, len, t);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  g.applyQuaternion(q);
  g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  return tint(g, color);
}

// Bakes a cheap ambient-occlusion gradient into a geometry's vertex colors: darker near its base
// (y = y0), full color by y0 + span. Multiplies whatever colors are there.
export function bakeAO(geo: THREE.BufferGeometry, y0: number, span: number, dark = 0.72) {
  const pos = geo.attributes.position;
  if (!geo.attributes.color) tint(geo, 0xffffff);
  const col = geo.attributes.color;
  for (let i = 0; i < pos.count; i++) {
    const k = THREE.MathUtils.clamp((pos.getY(i) - y0) / span, 0, 1);
    const f = dark + (1 - dark) * Math.sqrt(k);
    col.setXYZ(i, col.getX(i) * f, col.getY(i) * f, col.getZ(i) * f);
  }
  return geo;
}

// An instanced mesh from a list of [x, y, z, ry, sx, sy, sz, color?] entries.
export function instanced<M extends THREE.Material>(geo: THREE.BufferGeometry, mat: M, list: Inst[], { colors = null }: { colors?: THREE.ColorRepresentation[] | null } = {}) {
  if (mat.vertexColors && !geo.attributes.color) tint(geo, 0xffffff);
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  list.forEach((e, i) => {
    const [x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, col] = e;
    m.compose(p.set(x, y, z), q.setFromAxisAngle(up, ry), s.set(sx, sy, sz));
    mesh.setMatrixAt(i, m);
    if (col !== undefined || colors) mesh.setColorAt(i, c.set(col ?? colors![i % colors!.length]));
  });
  mesh.count = list.length;
  mesh.frustumCulled = false;
  return mesh;
}

// Merges plain geometries (keeps position, normal, color; drops the rest).
export function mergeGeos(geos: (THREE.BufferGeometry | null | undefined | false)[]) {
  let n = 0;
  const flat = geos.filter((g): g is THREE.BufferGeometry => !!g).map((g) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (!ng.attributes.color) tint(ng, 0xffffff);
    n += ng.attributes.position.count;
    return ng;
  });
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of flat) {
    pos.set(g.attributes.position.array, o * 3); nrm.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}
