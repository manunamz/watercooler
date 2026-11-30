// Shape-making for the dressed city: a vertex-colored geometry accumulator, walls tiled with a facade,
// flat, pitched and sawtooth roofs, oriented boxes and inset rings. Shared by dress.ts and towers.ts.

import * as THREE from 'three';
import type { Ring, Vec } from './kit';

// --- geometry accumulator ---------------------------------------------------------------------------
export class Acc {
  p: number[];
  n: number[];
  c: number[];
  uv: number[] | null;

  constructor(uv = true) { this.p = []; this.n = []; this.c = []; this.uv = uv ? [] : null; }
  tri(a: Vec, b: Vec, c: Vec, n: Vec, col: readonly Vec[], ua?: Vec, ub?: Vec, uc?: Vec) {
    this.p.push(...a, ...b, ...c); this.n.push(...n, ...n, ...n); this.c.push(...col[0], ...col[1], ...col[2]);
    if (this.uv) this.uv.push(...(ua || [0, 0]), ...(ub || [0, 0]), ...(uc || [0, 0]));
  }
  get count() { return this.p.length / 3; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}
export const C3 = (hex: THREE.ColorRepresentation, f = 1): [number, number, number] => { const c = new THREE.Color(hex); return [c.r * f, c.g * f, c.b * f]; };
export const UP: Vec = [0, 1, 0];

// walls of a ring from y0 to y1, with uvs tiling `tex` (tile tw x th meters), starting at perimeter u0
export function walls(acc: Acc, ring: Ring, y0: number, y1: number, vBase: number, tw: number, th: number, col: Vec, u0 = 0, ao = true, colTop?: Vec) {
  let area = 0; for (let k = 0; k < ring.length; k++) { const [x1, z1] = ring[k], [x2, z2] = ring[(k + 1) % ring.length]; area += x1 * z2 - x2 * z1; }
  const sign = Math.sign(area) || 1;
  const cTop = colTop ?? col, cBot = ao ? col.map((v) => v * 0.8) : col;
  let per = u0;
  for (let k = 0; k < ring.length; k++) {
    const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length];
    const ex = bx - ax, ez = bz - az, L = Math.hypot(ex, ez);
    if (L < 0.05) continue;
    const nx = (ez / L) * sign, nz = (-ex / L) * sign, nrm = [nx, 0, nz];
    const ua = per / tw, ub = (per + L) / tw; per += L;
    const v0 = (y0 - vBase) / th, v1 = (y1 - vBase) / th;
    const A = [ax, y0, az], B = [bx, y0, bz], Bt = [bx, y1, bz], At = [ax, y1, az];
    if (-ez * nx + ex * nz > 0) { acc.tri(A, B, Bt, nrm, [cBot, cBot, cTop], [ua, v0], [ub, v0], [ub, v1]); acc.tri(A, Bt, At, nrm, [cBot, cTop, cTop], [ua, v0], [ub, v1], [ua, v1]); }
    else { acc.tri(A, Bt, B, nrm, [cBot, cTop, cBot], [ua, v0], [ub, v1], [ub, v0]); acc.tri(A, At, Bt, nrm, [cBot, cTop, cTop], [ua, v0], [ua, v1], [ub, v1]); }
  }
  return per;
}
export function flatRoof(acc: Acc, ring: Ring, y: number, col: Vec) {
  let tris;
  try { tris = THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []); } catch { return; }
  for (const [a, b, c] of tris) {
    let A = [ring[a][0], y, ring[a][1]], B = [ring[b][0], y, ring[b][1]], Cc = [ring[c][0], y, ring[c][1]];
    if ((B[2] - A[2]) * (Cc[0] - A[0]) - (B[0] - A[0]) * (Cc[2] - A[2]) < 0) [B, Cc] = [Cc, B];
    acc.tri(A, B, Cc, UP, [col, col, col]);
  }
}
/** A footprint's minimum-area oriented rectangle: its corners, its long axis (ux, uz), size and center. */
export interface Obb { ring: Ring; ux: number; uz: number; len: number; wid: number; cx: number; cz: number }
export function obb(ring: Ring): Obb | null {
  let best: { ar: number; ux: number; uz: number; a0: number; a1: number; b0: number; b1: number } | null = null;
  for (let k = 0; k < ring.length; k++) {
    const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length];
    const L = Math.hypot(bx - ax, bz - az); if (L < 0.8) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, z] of ring) { const a = x * ux + z * uz, b = -x * uz + z * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const ar = (a1 - a0) * (b1 - b0);
    if (!best || ar < best.ar) best = { ar, ux, uz, a0, a1, b0, b1 };
  }
  if (!best) return null;
  const { ux, uz, a0, a1, b0, b1 } = best;
  const P = (a: number, b: number): [number, number] => [a * ux - b * uz, a * uz + b * ux];
  return { ring: [P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1)], ux, uz, len: a1 - a0, wid: b1 - b0, cx: P((a0 + a1) / 2, (b0 + b1) / 2)[0], cz: P((a0 + a1) / 2, (b0 + b1) / 2)[1] };
}
export function face(acc: Acc, a: Vec, b: Vec, c: Vec, col: Vec) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
  const l = Math.hypot(...n) || 1; n = n.map((v) => v / l);
  acc.tri(a, b, c, n, [col, col, col]);
}
// a pitched roof over an oriented rectangle, ridge along `along` ('len' or 'wid'); hip = true slopes the ends too
export function pitched(acc: Acc, o: Obb, y: number, colHex: number, rise: number, hip = false) {
  const { ux, uz, cx, cz } = o;
  const L = o.len / 2, W = o.wid / 2;
  const P = (a: number, b: number, yy: number) => [cx + a * ux - b * uz, yy, cz + a * uz + b * ux];
  const col = C3(colHex), side = C3(colHex, 0.8);
  const rl = hip ? Math.max(0, L - W) : L;
  const R0 = P(-rl, 0, y + rise), R1 = P(rl, 0, y + rise);
  const c00 = P(-L, -W, y), c10 = P(L, -W, y), c11 = P(L, W, y), c01 = P(-L, W, y);
  // two long slopes (double-sided material, so winding doesn't matter for visibility)
  face(acc, c00, c10, R1, col); face(acc, c00, R1, R0, col);
  face(acc, c11, c01, R0, side); face(acc, c11, R0, R1, side);
  face(acc, c10, c11, R1, side); face(acc, c01, c00, R0, side);
}
export function sawtooth(acc: Acc, o: Obb, y: number, colHex: number) {
  const n = Math.max(2, Math.round(o.len / 9));
  const step = o.len / n, W = o.wid / 2, rise = Math.min(4, step * 0.45);
  const { ux, uz, cx, cz } = o;
  const P = (a: number, b: number, yy: number) => [cx + a * ux - b * uz, yy, cz + a * uz + b * ux];
  const roof = C3(colHex), glass = C3(0x9fc4dc);
  for (let i = 0; i < n; i++) {
    const a0 = -o.len / 2 + i * step, a1 = a0 + step;
    const p0 = P(a0, -W, y), p1 = P(a1, -W, y), p2 = P(a1, W, y), p3 = P(a0, W, y);
    const t0 = P(a1, -W, y + rise), t1 = P(a1, W, y + rise);
    face(acc, p0, t0, t1, roof); face(acc, p0, t1, p3, roof);
    face(acc, p1, p2, t1, glass); face(acc, p1, t1, t0, glass);
    face(acc, p1, t0, p0, C3(colHex, 0.8)); face(acc, p2, p3, t1, C3(colHex, 0.8));
  }
}
export const shrink = (ring: Ring, f: number): Ring => { let cx = 0, cz = 0; for (const [x, z] of ring) { cx += x; cz += z; } cx /= ring.length; cz /= ring.length; return ring.map(([x, z]) => [cx + (x - cx) * f, cz + (z - cz) * f]); };

