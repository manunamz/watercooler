// The downtown towers, dressed to be the liveliest thing in the window: chamfered or rounded corners,
// glass that lightens toward the top where it catches the sky, pastel spandrel bands, stepped
// setbacks, and a crown on each of the tall ones (a band that glows in color at night, a spire, a
// mechanical penthouse or a roof garden), with red aviation lights on the tallest. Generic towers come
// through dress.ts; the named heroes (555 California, 101 California, 345 California and the
// Embarcadero Center slabs) are in heroes.ts.

import * as THREE from 'three';
import { gradientMap } from '../toon';
import { instanced, type Inst, type Ring, type Vec } from './kit';
import { Acc, C3, flatRoof, shrink, walls } from './shapes';

const hash = (i: number) => { let h = i | 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const SKY: Vec = [0.86, 0.93, 1.0];
const ACCENTS = [0xffd6a5, 0xf7c6c7, 0xcaffbf, 0xbde0fe, 0xffe8a3, 0xe2c6ff];
// the crowns that light up at night, each its own glow color
const CROWN_GLOW = [0xff9ec7, 0x7fe0e0, 0xffd27a];

type NightList = { mat: THREE.Material & { emissiveIntensity: number }; max: number }[];
export type DetailAdd = (k: 'hvac', x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number, col: number) => void;

export interface TowerKit { crowns: Acc[]; lights: Inst[] }
export const towerKit = (): TowerKit => ({ crowns: CROWN_GLOW.map(() => new Acc(false)), lights: [] });

/** Adds the crowns' meshes and the aviation lights once every tower is in. */
export function finishTowers(kit: TowerKit, group: THREE.Group, night: NightList) {
  kit.crowns.forEach((acc, i) => {
    if (!acc.count) return;
    const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap(), emissive: CROWN_GLOW[i], emissiveIntensity: 0 });
    const m = new THREE.Mesh(acc.geometry(), mat); m.frustumCulled = false; m.userData.noOutline = true;
    group.add(m); night.push({ mat, max: 0.9 });
  });
  if (kit.lights.length) {
    const mat = new THREE.MeshToonMaterial({ color: 0x8a2a20, emissive: 0xff2a1a, emissiveIntensity: 0, gradientMap: gradientMap() });
    const m = instanced(new THREE.SphereGeometry(0.8, 8, 6), mat, kit.lights);
    m.userData.noOutline = true;
    group.add(m); night.push({ mat, max: 2.2 });
  }
}

/** Corners cut at 45° (chamfer) or rounded, for a footprint that's roughly a box. */
export function softenCorners(ring: Ring, round: boolean): Ring {
  if (ring.length > 6) return ring;
  const out: Ring = [];
  for (let k = 0; k < ring.length; k++) {
    const p = ring[k], a = ring[(k + ring.length - 1) % ring.length], b = ring[(k + 1) % ring.length];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const c = Math.min(la, lb) * 0.18;
    const pa: [number, number] = [p[0] + (a[0] - p[0]) / la * c, p[1] + (a[1] - p[1]) / la * c], pb: [number, number] = [p[0] + (b[0] - p[0]) / lb * c, p[1] + (b[1] - p[1]) / lb * c];
    out.push(pa);
    if (round) {
      // a quarter-round through the corner: two extra points pulled in toward the corner
      for (const t of [0.33, 0.67]) {
        const q0 = [pa[0] + (p[0] - pa[0]) * t, pa[1] + (p[1] - pa[1]) * t], q1 = [p[0] + (pb[0] - p[0]) * t, p[1] + (pb[1] - p[1]) * t];
        out.push([q0[0] + (q1[0] - q0[0]) * t, q0[1] + (q1[1] - q0[1]) * t]);
      }
    }
    out.push(pb);
  }
  return out;
}

export interface TowerArgs {
  i: number; ring: Ring; cx: number; cz: number; gc: number; wy0: number; top: number; h: number; fp: number;
  acc: Acc; tex: { w: number; h: number }; stoneAcc: Acc; stoneTex: { w: number; h: number }; roofs: Acc;
  col: Vec; glassy: boolean; stoneCol: Vec; roofCol: number; near: boolean; mid: boolean; add: DetailAdd;
}

/** Builds one tower's walls, setbacks, bands and crown. Returns the top of its roof. */
export function dressTower(kit: TowerKit, a: TowerArgs): number {
  const u1 = hash(a.i * 5 + 3), u2 = hash(a.i * 11 + 7), u3 = hash(a.i * 23 + 1), u4 = hash(a.i * 31 + 9);
  let ring = a.mid && a.ring.length <= 6 && u1 < 0.55 ? softenCorners(a.ring, u1 < 0.2) : a.ring;
  // glass lightens toward the top, as if it caught the sky; stone warms slightly
  const tint = (t: number): Vec => a.glassy ? a.col.map((v, k) => v + (SKY[k] - v) * t) as Vec : a.col.map((v) => Math.min(1, v * (1 + t * 0.08))) as Vec;
  const H = a.top - a.gc;
  const tiers = !a.mid || a.fp < 400 || H < 70 ? [1] : H > 140 && u2 < 0.5 ? [0.5, 0.78, 1] : [0.62 + u2 * 0.12, 1];
  let y = a.wy0, u0 = 0;
  for (let t = 0; t < tiers.length; t++) {
    const y1 = a.gc + H * tiers[t];
    const f0 = (y - a.gc) / H, f1 = tiers[t];
    walls(a.acc, ring, y, y1, a.gc, a.tex.w, a.tex.h, tint(f0 * 0.5), u0, t === 0, tint(f1 * 0.5));
    if (t < tiers.length - 1) {
      flatRoof(a.roofs, ring, y1, C3(0xd8d0c4));
      if (u3 < 0.4 && a.near) flatRoof(a.roofs, shrink(ring, 0.9), y1 + 0.3, C3(0x8cc47a)); // a terrace garden on the setback
      ring = shrink(ring, 0.8 - u4 * 0.06);
    }
    y = y1; u0 = 0;
  }
  // pastel spandrel bands every few storeys, on some of the glass towers
  if (a.glassy && a.mid && u4 < 0.45) {
    const accent = C3(ACCENTS[Math.floor(u3 * ACCENTS.length)]);
    const step = 14 + Math.floor(u2 * 3) * 3.5;
    let lo = a.gc + 12, tierIdx = 0, r = a.ring.length <= 6 && u1 < 0.55 ? softenCorners(a.ring, u1 < 0.2) : a.ring;
    for (let yy = lo; yy < a.top - 4; yy += step) {
      while (tierIdx < tiers.length - 1 && yy > a.gc + H * tiers[tierIdx]) { r = shrink(r, 0.8 - u4 * 0.06); tierIdx++; }
      walls(a.roofs, shrink(r, 1.006), yy, yy + 0.9, 0, 1, 1, accent, 0, false);
    }
    void lo;
  }
  let roofTop = a.top;
  // the crown
  if (H > 85 && a.mid) {
    const kind = u3 < 0.4 ? 'lit' : u3 < 0.6 ? 'spire' : u3 < 0.85 ? 'mech' : 'garden';
    if (kind === 'lit') {
      const cr = shrink(ring, 0.92), ch = Math.min(14, H * 0.08);
      const k = Math.floor(u4 * kit.crowns.length);
      walls(kit.crowns[k], cr, a.top, a.top + ch, a.top, 1, 1, [0.98, 0.97, 0.95], 0, false);
      flatRoof(kit.crowns[k], cr, a.top + ch, [0.95, 0.94, 0.92]);
      roofTop = a.top + ch;
    } else if (kind === 'mech') {
      const pr = shrink(ring, 0.55), ph = 6 + u2 * 4;
      walls(a.stoneAcc, pr, a.top, a.top + ph, a.top, a.stoneTex.w, a.stoneTex.h, a.stoneCol, 0, false);
      flatRoof(a.roofs, pr, a.top + ph, C3(0xe2dace));
      a.add('hvac', a.cx, a.top + ph, a.cz, u1 * 6, 4, 2, 4, 0xc8ccd0);
      roofTop = a.top + ph + 2;
    } else if (kind === 'garden') {
      flatRoof(a.roofs, shrink(ring, 0.85), a.top + 0.3, C3(0x86c070));
    }
    flatRoof(a.roofs, ring, a.top - 0.4, C3(a.roofCol));
    if (kind === 'spire' || H > 160) { const sh = 18 + u2 * 22; a.add('hvac', a.cx, roofTop, a.cz, 0, 1.1, sh, 1.1, 0xeef0f2); roofTop += sh; }
  } else flatRoof(a.roofs, ring, a.top - 0.4, C3(a.roofCol));
  if (H > 150) kit.lights.push([a.cx, roofTop + 0.5, a.cz]);
  return roofTop;
}
