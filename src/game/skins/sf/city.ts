// The city from data: terrain from the elevation grid with streets, parks and water painted onto it,
// OpenStreetMap building footprints extruded with roofs (near: real footprints, gabled houses; far:
// boxes), trees, parked cars, and the street polylines the traffic drives on. All merged or
// instanced; one mesh per facade paint. Map data © OpenStreetMap contributors (ODbL).

import * as THREE from 'three';
import { canvasTexture, rng, tint, vc } from '../../util.js';
import { COMPOSE, GROUND, SEA, demGrid, groundY, inView, isWater, rawElev, surfaceY, toWorld } from './geo.js';
import { instanced, mergeGeos, type CityCtx, type Inst, type Ring, type Vec } from './kit.js';
import { buildDressedBuildings } from './dress.js';
import type { CityData } from './data.js';
import type { Exclusion } from './sites.js';

// facade paints for the taller buildings (wall, glass, window share of a bay and a storey)
export const PAINTS = [
  { wall: '#f1e6d2', glass: '#a9d6f5', wide: 0.5, tall: 0.55 },
  { wall: '#e9d2b0', glass: '#9cc9ea', wide: 0.5, tall: 0.55 },
  { wall: '#d99a7e', glass: '#b8e0f7', wide: 0.45, tall: 0.55 },
  { wall: '#f3c9c0', glass: '#bfe3ff', wide: 0.5, tall: 0.55 },
  { wall: '#f4e3b0', glass: '#a9d6f5', wide: 0.45, tall: 0.5 },
  { wall: '#c2ccd6', glass: '#e6f4ff', wide: 0.55, tall: 0.55 },
  { wall: '#bcd6c4', glass: '#d8f0ff', wide: 0.5, tall: 0.55 },
  { wall: '#5f7f9c', glass: '#9fd0ea', wide: 0.9, tall: 0.8, glassy: true },
  { wall: '#4f8a8a', glass: '#a2e0dc', wide: 0.9, tall: 0.8, glassy: true },
  { wall: '#8aa6c2', glass: '#d6ecfa', wide: 0.9, tall: 0.8, glassy: true },
];
type Paint = (typeof PAINTS)[number];
const STONE = [0, 1, 2, 3, 4, 5, 6], GLASSY = [7, 8, 9];

// pastel walls for the low buildings, by class (house, apartments, commercial, office, civic, church, industrial, small, other)
const LOW: Record<string, number[]> = {
  house: [0xb8e0d2, 0xf6e3a1, 0xf7c6c7, 0xbcd7f0, 0xd8c8f0, 0xf9d0a8, 0xf4efe2, 0xc8e6b0, 0xf2b8a0, 0xfff4d8, 0xa8d0e0],
  apartments: [0xf1e3c8, 0xe9d8c0, 0xf4c8b0, 0xf4e3b0, 0xd8e4ec, 0xe8d0d8, 0xd0e4d4],
  commercial: [0xf4e3b0, 0xf1dccb, 0xe8b4a0, 0xbcd6c4, 0xf7d6c0],
  office: [0xe8dcc8, 0xd8dfe6, 0xf1e6d2],
  civic: [0xf2ead8, 0xe8dcc0, 0xd8d0c4],
  church: [0xfbf6ec, 0xf2ead8],
  industrial: [0xd8d0c4, 0xc8ccd0, 0xe0d4bc, 0xbcc8d0],
  small: [0xd8d0c4, 0xe8dcc8],
  other: [0xece2d0, 0xf1e3c8, 0xe0d4bc],
};
const ROOFS = [0x8a5a4a, 0x6a6a72, 0x9a7a6a, 0x5a5a62, 0xb87a5a, 0x7a6a5e];
const FLATROOF = [0xe8e0d4, 0xd8d2c8, 0xcfd6dc, 0xe4d8c4, 0xd4ccc0];

// ground paint colors (multiplied by the terrain's own color)
const AREA_COL: Record<string, string> = { park: '#9fd08a', wood: '#6fae5a', scrub: '#b8c47a', grass: '#a8d48e', beach: '#f6e6bc', water: '#5aa2c8', pier: '#cdbba0', golf: '#9ed88a', cemetery: '#b4d09c', pitch: '#8cca78', rock: '#c8bca8', parking: '#e4dccf' };
const STREET_W: Record<string, number> = { motorway: 20, primary: 16, secondary: 13, residential: 10, service: 5, pedestrian: 7, footway: 2, steps: 3, cable: 2.4, pier: 9 };

function facadeTex(p: Paint) {
  return canvasTexture(256, 256, (g, w) => {
    g.fillStyle = p.wall; g.fillRect(0, 0, w, w);
    const ww = 64 * p.wide, wh = 64 * p.tall;
    for (let fy = 0; fy < 4; fy++) {
      if (!p.glassy) { g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, fy * 64 + 60, w, 4); }
      for (let fx = 0; fx < 4; fx++) {
        const x = fx * 64 + (64 - ww) / 2, y = fy * 64 + 64 * 0.18;
        g.fillStyle = p.glass; g.fillRect(x, y, ww, wh);
        g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(x + ww * 0.14, y, ww * 0.1, wh);
        g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x - 2, y + wh, ww + 4, 3);
      }
    }
  });
}
function litTex(seed: number, p: Paint) {
  const r = rng(seed);
  return canvasTexture(256, 256, (g, w) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, w);
    const ww = 64 * p.wide, wh = 64 * p.tall;
    for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) {
      if (r() < 0.5) continue;
      const k = r();
      g.fillStyle = k < 0.12 ? '#9ec9ff' : k < 0.55 ? '#ffd27a' : '#ffe6b0';
      g.fillRect(fx * 64 + (64 - ww) / 2, fy * 64 + 64 * 0.18, ww, wh);
    }
  });
}
// low buildings: a white wall (the vertex color paints it) with two windows a storey, cornice lines
function lowTex() {
  return canvasTexture(128, 128, (g, w) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, w);
    for (const y of [10, 74]) for (const x of [14, 74]) {
      g.fillStyle = '#fffaf2'; g.fillRect(x - 4, y - 4, 44, 50);
      g.fillStyle = '#8fb4cc'; g.fillRect(x, y, 36, 42);
      g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(x + 5, y, 5, 42);
      g.fillStyle = '#fffaf2'; g.fillRect(x, y + 19, 36, 3);
    }
    g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(0, 60, w, 4); g.fillRect(0, 124, w, 4);
  });
}
function lowLitTex() {
  const r = rng(12);
  return canvasTexture(128, 128, (g, w) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, w);
    for (const y of [10, 74]) for (const x of [14, 74]) if (r() < 0.45) { g.fillStyle = r() < 0.5 ? '#ffcf8a' : '#ffe2b0'; g.fillRect(x, y, 40, 40); }
  });
}

const hash = (i: number) => { let h = i | 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// --- geometry accumulators ---------------------------------------------------------------------------
class Acc {
  p: number[];
  n: number[];
  c: number[];
  uv: number[] | null;

  constructor(uv = true) { this.p = []; this.n = []; this.c = []; this.uv = uv ? [] : null; }
  /** One triangle: corners, a normal, a color per corner, and uvs (needed when this one has them). */
  tri(a: Vec, b: Vec, c: Vec, n: Vec, col: readonly Vec[], ua?: Vec, ub?: Vec, uc?: Vec) {
    this.p.push(...a, ...b, ...c); this.n.push(...n, ...n, ...n);
    this.c.push(...col[0], ...col[1], ...col[2]);
    if (this.uv) this.uv.push(...ua!, ...ub!, ...uc!);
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
const C3 = (hex: THREE.ColorRepresentation, f = 1) => { const c = new THREE.Color(hex); return [c.r * f, c.g * f, c.b * f]; };

// The landmark sites: their OSM footprints are skipped and the hand-made models stand in.
export function isExcluded(x: number, z: number, excl: Exclusion[]) {
  for (const e of excl) if ((x - e.x) ** 2 + (z - e.z) ** 2 < e.r * e.r) return true;
  return false;
}

// ---------------------------------------------------------------------------------------------------
export function buildCityFromData(ctx: CityCtx, data: CityData, excl: Exclusion[]) {
  const { group, night, quality } = ctx;
  const low = quality === 'low', high = quality === 'high';
  const stats: { buildings?: ReturnType<typeof buildDressedBuildings>; trees?: ReturnType<typeof buildTrees> } = {};
  const ground = buildGround(ctx, data, low, high);
  const streets = streetPolylines(data);
  // every footprint dressed for its neighborhood (see dress.ts)
  const b = buildDressedBuildings(ctx, data, excl, streets, { isExcluded });
  const t = buildTrees(ctx, data, low, high);
  stats.buildings = b; stats.trees = t;
  void group; void night; void ground;
  return { streets, stats };
}

// --- the ground: terrain mesh (fine near, coarse far) wearing a painted map ------------------------
function axis(lo: number, hi: number, fineLo: number, fineHi: number, fine: number, coarse: number) {
  const out: number[] = [];
  let v = lo;
  while (v < hi) {
    out.push(v);
    const inFine = v >= fineLo - 1e-6 && v < fineHi - 1e-6;
    let next = v + (inFine ? fine : coarse);
    if (v < fineLo && next > fineLo) next = fineLo;
    if (v < fineHi && next > fineHi && inFine) next = fineHi;
    v = next;
  }
  out.push(hi);
  return out;
}

// near texture rectangle (city space), where the ground gets its detailed map
const NEAR = { x0: -8400, x1: 1600, z0: -5400, z1: 1600 };
/** A rectangle of city space. */
type Rect = typeof NEAR;

function buildGround(ctx: CityCtx, data: CityData, low: boolean, high: boolean) {
  const { group, night } = ctx;
  const G = demGrid();
  const X0 = G.x0, X1 = G.x0 + (G.w - 1) * G.step, Z0 = G.z0, Z1 = G.z0 + (G.h - 1) * G.step;
  const fine = low ? 90 : high ? 30 : 55, coarse = low ? 300 : 170;
  const xs = axis(X0, X1, NEAR.x0, NEAR.x1, fine, coarse), zs = axis(Z0, Z1, NEAR.z0, NEAR.z1, fine, coarse);

  // where the city is: a coarse grid of building footprint presence, so open land gets natural colors
  const UC = 150, uw = Math.ceil((X1 - X0) / UC) + 1, uh = Math.ceil((Z1 - Z0) / UC) + 1;
  const urban = new Float32Array(uw * uh);
  const q = data.header.quantum.building;
  for (let i = 0; i < data.bN.length; i++) {
    const o = data.bO[i];
    const x = data.bV[o * 2] * q, z = data.bV[o * 2 + 1] * q;
    const ui = Math.floor((x - X0) / UC), uj = Math.floor((z - Z0) / UC);
    if (ui >= 0 && uj >= 0 && ui < uw && uj < uh) urban[uj * uw + ui] += 1;
  }
  const urbanAt = (x: number, z: number) => {
    const fx = (x - X0) / UC - 0.5, fz = (z - Z0) / UC - 0.5, i = Math.floor(fx), j = Math.floor(fz);
    let s = 0;
    for (let dj = -1; dj <= 2; dj++) for (let di = -1; di <= 2; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < uw && jj < uh) s += Math.min(urban[jj * uw + ii], 6) / (1 + Math.hypot(ii - fx, jj - fz)); }
    return Math.min(1, s / 10);
  };
  const cream = new THREE.Color(0xf6eee2), gold = new THREE.Color(0xdcc27c), green = new THREE.Color(0x8ab868), sand = new THREE.Color(0xf2e2b8), floor = new THREE.Color(0x7aa8bc);
  const nz = (x: number, z: number) => Math.sin(x * 0.0021 + Math.sin(z * 0.0017) * 2) * 0.5 + Math.sin(z * 0.0031 - x * 0.0013) * 0.5;

  const W = xs.length, H = zs.length;
  const pos = new Float32Array(W * H * 3), col = new Float32Array(W * H * 3), uvN = new Float32Array(W * H * 2), uvF = new Float32Array(W * H * 2);
  const c = new THREE.Color();
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = xs[i], z = zs[j], k = j * W + i;
    const e = rawElev(x, z);
    pos[k * 3] = x; pos[k * 3 + 1] = surfaceY(x, z) - (e < 0.4 ? 2 : 0); pos[k * 3 + 2] = z;
    if (e < 0.4) c.copy(floor);
    else if (e < 3 && urbanAt(x, z) < 0.3) c.copy(sand);
    else {
      const u = urbanAt(x, z);
      c.copy(gold).lerp(green, THREE.MathUtils.clamp(0.45 + nz(x, z) * 0.5 - (e - 150) / 600, 0, 1)).lerp(cream, u);
    }
    col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    uvN[k * 2] = (x - NEAR.x0) / (NEAR.x1 - NEAR.x0); uvN[k * 2 + 1] = 1 - (z - NEAR.z0) / (NEAR.z1 - NEAR.z0);
    uvF[k * 2] = (x - X0) / (X1 - X0); uvF[k * 2 + 1] = 1 - (z - Z0) / (Z1 - Z0);
  }
  const inNear = (i: number, j: number) => xs[i] >= NEAR.x0 - 1e-6 && xs[i + 1] <= NEAR.x1 + 1e-6 && zs[j] >= NEAR.z0 - 1e-6 && zs[j + 1] <= NEAR.z1 + 1e-6;
  const idxN: number[] = [], idxF: number[] = [];
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = j * W + i, b = a + 1, d = a + W, e = d + 1;
    (inNear(i, j) ? idxN : idxF).push(a, d, b, b, d, e);
  }
  const mk = (idx: number[], uv: Float32Array) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  // paint the maps
  const nearW = low ? 2048 : 4096, nearH = Math.round(nearW * (NEAR.z1 - NEAR.z0) / (NEAR.x1 - NEAR.x0));
  const nearMap = paintMap(data, NEAR, nearW, nearH, false);
  const nearLit = paintMap(data, NEAR, nearW / 2, nearH / 2, true);
  const farMap = paintMap(data, { x0: X0, x1: X1, z0: Z0, z1: Z1 }, low ? 1024 : 2048, Math.round((low ? 1024 : 2048) * (Z1 - Z0) / (X1 - X0)), false);
  const nearMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: nearMap, emissiveMap: nearLit, emissive: 0xffffff, emissiveIntensity: 0, roughness: 1 });
  const farMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: farMap, roughness: 1 });
  const nearMesh = new THREE.Mesh(mk(idxN, uvN), nearMat), farMesh = new THREE.Mesh(mk(idxF, uvF), farMat);
  nearMesh.userData.noOutline = farMesh.userData.noOutline = true;
  group.add(nearMesh, farMesh);
  night.push({ mat: nearMat, max: 0.9 });
  return { tris: (idxN.length + idxF.length) / 3 };
}

function paintMap(data: CityData, R: Rect, W: number, H: number, lit: boolean) {
  const sx = W / (R.x1 - R.x0), sz = H / (R.z1 - R.z0);
  const X = (x: number) => (x - R.x0) * sx, Z = (z: number) => (z - R.z0) * sz;
  return canvasTexture(W, H, (g) => {
    g.fillStyle = lit ? '#000' : '#fff'; g.fillRect(0, 0, W, H);
    g.lineJoin = g.lineCap = 'round';
    const cls = data.header.classes;
    const qa = data.header.quantum.area;
    if (!lit) {
      // areas, big first so small parks and ponds sit on top
      const order = [...data.aN.keys()].sort((a, b) => data.aN[b] - data.aN[a]);
      for (const i of order) {
        const name = cls.area[data.aC[i]];
        g.fillStyle = AREA_COL[name] || '#e0d8c8';
        g.beginPath();
        for (let k = data.aO[i]; k < data.aO[i + 1]; k++) { const x = X(data.aV[k * 2] * qa), z = Z(data.aV[k * 2 + 1] * qa); k === data.aO[i] ? g.moveTo(x, z) : g.lineTo(x, z); }
        g.closePath(); g.fill();
      }
    }
    // streets: a soft edge, then the roadway; footpaths dashed; cable car slots dark
    const draw = (filter: (name: string) => boolean, width: (name: string) => number, style: string, dash?: number[]) => {
      g.strokeStyle = style; g.setLineDash(dash || []);
      for (let i = 0; i < data.sN.length; i++) {
        const name = cls.street[data.sC[i]];
        if (!filter(name)) continue;
        g.lineWidth = Math.max(0.8, width(name) * sx);
        g.beginPath();
        for (let k = data.sO[i]; k < data.sO[i + 1]; k++) { const x = X(data.sV[k * 2]), z = Z(data.sV[k * 2 + 1]); k === data.sO[i] ? g.moveTo(x, z) : g.lineTo(x, z); }
        g.stroke();
      }
    };
    const roads = (n: string) => /motorway|primary|secondary|residential|service|pedestrian/.test(n);
    if (lit) {
      draw(roads, (n) => STREET_W[n] * 0.5, 'rgba(255,190,110,0.9)');
      return;
    }
    const fine = sx > 0.2;
    draw(roads, (n) => STREET_W[n] + 3, '#e6dccd');
    draw(roads, (n) => STREET_W[n], '#d4c8b6');
    if (fine) {
      draw((n) => /motorway|primary|secondary/.test(n), () => 0.6, 'rgba(255,255,255,0.8)', [6 * sx, 6 * sx]);
      draw((n) => n === 'footway', () => 1.6, '#efe2c8', [3 * sx, 2 * sx]);
      draw((n) => n === 'steps', () => 3, '#cbbca6', [1 * sx, 1 * sx]);
      draw((n) => n === 'cable', () => 1.4, '#6a5e56');
    }
    draw((n) => n === 'pier', (n) => STREET_W[n], '#cdbba0');
  }, { mipmaps: true });
}

// --- buildings ------------------------------------------------------------------------------------------
function buildBuildings(ctx: CityCtx, data: CityData, excl: Exclusion[], low: boolean, high: boolean) {
  const { group, night } = ctx;
  const q = data.header.quantum.building;
  const BC = data.header.classes.building;
  const walls = PAINTS.map(() => new Acc()), lowWalls = new Acc(), roofs = new Acc(false);
  const capCone = (wx: number, wz: number) => { const dd = Math.hypot(wx, wz) || 1; return wz < -0.05 * dd || (wx < 0 && wz < 0.45 * dd); };
  let built = 0, skipped = 0;
  const xs: number[] = [], zs: number[] = [];
  for (let i = 0; i < data.bN.length; i++) {
    const n = data.bN[i], o = data.bO[i];
    xs.length = zs.length = 0;
    let cx = 0, cz = 0;
    for (let k = 0; k < n; k++) { const x = data.bV[(o + k) * 2] * q, z = data.bV[(o + k) * 2 + 1] * q; xs.push(x); zs.push(z); cx += x; cz += z; }
    cx /= n; cz /= n;
    const d = Math.hypot(cx, cz);
    // the window only sees forward and to the left; skip what's behind the walls
    if (d > 350 && !inView(cx, cz)) { skipped++; continue; }
    if (isExcluded(cx, cz, excl)) { skipped++; continue; }
    const cls = BC[data.bC[i] & 15], hv = (data.bC[i] >> 4) / 16 + hash(i) * 0.06;
    let h = data.bH[i] / 10 * COMPOSE.heights;
    if (low && ((h < 9 && d > 2200) || d > 7000 && h < 25)) { skipped++; continue; }
    if (!high && h < 4.5 && d > 3500) { skipped++; continue; }
    if (isWater(cx, cz) && h < 3) { skipped++; continue; }
    // composition: nothing near the window tall enough to wall it off
    const [wx, wz] = toWorld(cx, cz);
    if (d < COMPOSE.capRange && capCone(wx, wz)) { const k = 0.6 * (COMPOSE.capBase + COMPOSE.capSlope * d), m = k / 1.5; if (h > k) h = k + m * (1 - Math.exp(-(h - k) / m)); }
    // ground: the lowest point under the footprint, so hillside buildings don't float
    let gmin = Infinity;
    for (let k = 0; k < n; k += Math.max(1, Math.floor(n / 8))) gmin = Math.min(gmin, groundY(xs[k], zs[k]));
    const gc = groundY(cx, cz);
    gmin = Math.min(gmin, gc);
    const y0 = gmin - 2, top = gc + h;
    // far away: an oriented box instead of the footprint
    let ring: Ring = xs.map((x, k) => [x, zs[k]]);
    if ((d > 4200 || (low && d > 2000)) && n > 4) ring = obb(ring);
    let area = 0;
    for (let k = 0; k < ring.length; k++) { const [x1, z1] = ring[k], [x2, z2] = ring[(k + 1) % ring.length]; area += x1 * z2 - x2 * z1; }
    area /= 2;
    if (Math.abs(area) < 1) continue;
    const sign = Math.sign(area);
    // paint
    const tall = h >= 24;
    let wallCol: number, acc: Acc, tile: number;
    if (tall) {
      const paint = (cls === 'office' && h > 50) ? GLASSY[Math.floor(hv * GLASSY.length) % GLASSY.length] : STONE[Math.floor(hv * STONE.length) % STONE.length];
      acc = walls[paint]; wallCol = 0xffffff; tile = 14;
    } else {
      const fa = Math.abs(fpArea(xs, zs));
      const look = (cls === 'other' || cls === 'house' || cls === 'apartments') ? (fa < 320 && h < 16 ? 'house' : fa < 1500 ? 'apartments' : 'other') : cls;
      const pal = LOW[look] || LOW.other;
      acc = lowWalls; wallCol = pal[Math.floor(hv * pal.length) % pal.length]; tile = cls === 'house' ? 7.5 : 8;
    }
    const jit = 0.94 + hash(i + 7) * 0.08;
    const cTop = C3(wallCol, jit), cBot = C3(wallCol, jit * 0.74);
    let per = hash(i + 3) * 8;
    for (let k = 0; k < ring.length; k++) {
      const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length];
      const ex = bx - ax, ez = bz - az, L = Math.hypot(ex, ez);
      if (L < 0.05) continue;
      // outward normal: for a positive shoelace area (x east, z south) it's (ez, -ex)
      const nx = (ez / L) * sign, nz = (-ex / L) * sign;
      const u0 = per / tile, u1 = (per + L) / tile; per += L;
      const v0 = (y0 - gc) / tile + 0.25, v1 = (top - gc) / tile + 0.25;
      const A = [ax, y0, az], B = [bx, y0, bz], Bt = [bx, top, bz], At = [ax, top, az];
      const nrm = [nx, 0, nz];
      // winding: a,b,bt faces (-ez, ex); flip when the outward normal is the other way
      if (-ez * nx + ex * nz > 0) {
        acc.tri(A, B, Bt, nrm, [cBot, cBot, cTop], [u0, v0], [u1, v0], [u1, v1]);
        acc.tri(A, Bt, At, nrm, [cBot, cTop, cTop], [u0, v0], [u1, v1], [u0, v1]);
      } else {
        acc.tri(A, Bt, B, nrm, [cBot, cTop, cBot], [u0, v0], [u1, v1], [u1, v0]);
        acc.tri(A, At, Bt, nrm, [cBot, cTop, cTop], [u0, v0], [u0, v1], [u1, v1]);
      }
    }
    // roofs: small houses get a gable over their oriented box; everything else a flat roof with a parapet line
    const absA = Math.abs(area);
    if ((cls === 'house' || cls === 'other' || cls === 'apartments') && absA < 320 && h < 16 && ring.length <= 8 && hash(i + 13) < 0.7) gable(roofs, obb(ring), top, ROOFS[Math.floor(hash(i + 11) * ROOFS.length)]);
    else {
      flatRoof(roofs, ring, top + 0.05, C3(FLATROOF[Math.floor(hash(i + 5) * FLATROOF.length)]));
      if (tall && absA > 300 && !low && d < 3000) roofClutter(roofs, ring, top, i);
    }
    built++;
  }
  const lowMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: wrap(lowTex()), emissiveMap: wrap(lowLitTex()), emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85 });
  if (lowWalls.count) { group.add(mesh(lowWalls.geometry(), lowMat)); night.push({ mat: lowMat, max: 0.9 }); }
  const litStone = wrap(litTex(3, PAINTS[0])), litGlass = wrap(litTex(4, PAINTS[7]));
  PAINTS.forEach((p, k) => {
    if (!walls[k].count) return;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: wrap(facadeTex(p)), emissiveMap: p.glassy ? litGlass : litStone, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.75 });
    group.add(mesh(walls[k].geometry(), mat));
    night.push({ mat, max: 1.0 });
  });
  group.add(mesh(roofs.geometry(), vc({ roughness: 0.9 })));
  let tris = roofs.count / 3 + lowWalls.count / 3; for (const w of walls) tris += w.count / 3;
  return { built, skipped, tris: Math.round(tris) };
}
const fpArea = (xs: number[], zs: number[]) => { let a = 0; for (let k = 0; k < xs.length; k++) { const j = (k + 1) % xs.length; a += xs[k] * zs[j] - xs[j] * zs[k]; } return a / 2; };
const wrap = <T extends THREE.Texture>(t: T) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const x = new THREE.Mesh(g, m); x.userData.noOutline = true; x.frustumCulled = false; return x; };

// the minimum-area oriented rectangle, from the footprint's edge directions
function obb(ring: Ring): Ring {
  let best: { ar: number; ux: number; uz: number; a0: number; a1: number; b0: number; b1: number } | null = null;
  for (let k = 0; k < ring.length; k++) {
    const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length];
    const L = Math.hypot(bx - ax, bz - az); if (L < 1) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, z] of ring) { const a = x * ux + z * uz, b = -x * uz + z * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const ar = (a1 - a0) * (b1 - b0);
    if (!best || ar < best.ar) best = { ar, ux, uz, a0, a1, b0, b1 };
  }
  if (!best) return ring;
  const { ux, uz, a0, a1, b0, b1 } = best;
  const P = (a: number, b: number): [number, number] => [a * ux - b * uz, a * uz + b * ux];
  return [P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1)];
}

const UP: Vec = [0, 1, 0];
function flatRoof(acc: Acc, ring: Ring, y: number, col: Vec) {
  const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
  let tris;
  try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch { return; }
  for (const [a, b, c] of tris) {
    let A = [ring[a][0], y, ring[a][1]], B = [ring[b][0], y, ring[b][1]], Cc = [ring[c][0], y, ring[c][1]];
    // face up: (B-A) x (C-A) must have +y
    const cy = (B[2] - A[2]) * (Cc[0] - A[0]) - (B[0] - A[0]) * (Cc[2] - A[2]);
    if (cy < 0) [B, Cc] = [Cc, B];
    acc.tri(A, B, Cc, UP, [col, col, col]);
  }
}

function gable(acc: Acc, rect: Ring, y: number, colHex: number) {
  // rect: 4 corners; the ridge runs along the longer side
  let [p0, p1, p2, p3] = rect;
  if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < Math.hypot(p3[0] - p0[0], p3[1] - p0[1])) [p0, p1, p2, p3] = [p1, p2, p3, p0];
  const w = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]);
  const rh = Math.min(5, w * 0.42);
  const m03 = [(p0[0] + p3[0]) / 2, (p0[1] + p3[1]) / 2], m12 = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
  const V = (p: readonly number[], yy: number) => [p[0], yy, p[1]];
  const col = C3(colHex), side = C3(colHex, 0.82);
  const R0 = V(m03, y + rh), R1 = V(m12, y + rh);
  const face = (a: number[], b: number[], c: number[], cl: Vec) => {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    if (n[1] < 0 || (Math.abs(n[1]) < 1e-6 && false)) { [b, c] = [c, b]; n = n.map((v) => -v); }
    const l = Math.hypot(...n) || 1;
    acc.tri(a, b, c, n.map((v) => v / l), [cl, cl, cl]);
  };
  // two slopes and two gable ends (the ends face sideways: keep whichever winding points outward)
  face(V(p0, y), V(p1, y), R1, col); face(V(p0, y), R1, R0, col);
  face(V(p3, y), R1, V(p2, y), col); face(V(p3, y), R0, R1, col);
  const end = (a: number[], b: number[], r: number[]) => {
    const ab = [b[0] - a[0], 0, b[2] - a[2]], ar = [r[0] - a[0], r[1] - a[1], r[2] - a[2]];
    let n = [ab[1] * ar[2] - ab[2] * ar[1], ab[2] * ar[0] - ab[0] * ar[2], ab[0] * ar[1] - ab[1] * ar[0]];
    const mid = [(p0[0] + p1[0] + p2[0] + p3[0]) / 4, (p0[1] + p1[1] + p2[1] + p3[1]) / 4];
    const out = [a[0] - mid[0], a[2] - mid[1]];
    if (n[0] * out[0] + n[2] * out[1] < 0) { [a, b] = [b, a]; n = n.map((v) => -v); }
    const l = Math.hypot(...n) || 1;
    acc.tri(a, b, r, n.map((v) => v / l), [side, side, side]);
  };
  end(V(p0, y), V(p3, y), R0); end(V(p1, y), V(p2, y), R1);
}

function roofClutter(acc: Acc, ring: Ring, top: number, i: number) {
  // a plant room and maybe a water tank, near the middle of the roof
  let cx = 0, cz = 0; for (const [x, z] of ring) { cx += x; cz += z; } cx /= ring.length; cz /= ring.length;
  const s = 3 + hash(i + 21) * 4;
  boxInto(acc, cx, top, cz, s * 1.6, 3.2, s, C3(0xc8c2b8));
  if (hash(i + 23) < 0.4) boxInto(acc, cx + s, top, cz + s * 0.4, 3.6, 4.5, 3.6, C3(0x9a7a5a));
  if (hash(i + 29) < 0.3) boxInto(acc, cx - s, top, cz - s * 0.5, s * 1.4, 0.5, s, C3(0x7fb86a));
}
function boxInto(acc: Acc, x: number, y: number, z: number, w: number, h: number, d: number, col: Vec) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y + h / 2, z);
  const p = g.attributes.position, n = g.attributes.normal;
  for (let k = 0; k < p.count; k += 3) acc.tri([p.getX(k), p.getY(k), p.getZ(k)], [p.getX(k + 1), p.getY(k + 1), p.getZ(k + 1)], [p.getX(k + 2), p.getY(k + 2), p.getZ(k + 2)], [n.getX(k), n.getY(k), n.getZ(k)], [col, col, col]);
}

// --- trees: OSM's street trees, plus woods and parks filled in -------------------------------------
function buildTrees(ctx: CityCtx, data: CityData, low: boolean, high: boolean) {
  const { group } = ctx;
  const r = rng(808);
  const pts: [number, number, number][] = [];
  const cap = low ? 1800 : high ? 9000 : 3600;
  for (let i = 0; i < data.tV.length / 2; i++) {
    const x = data.tV[i * 2], z = data.tV[i * 2 + 1];
    if (Math.hypot(x, z) < 5500 && inView(x, z)) pts.push([x, z, 0.7]);
  }
  const cls = data.header.classes, qa = data.header.quantum.area;
  const dens: Record<string, number> = { wood: 1 / 260, park: 1 / 1400, scrub: 1 / 2400, golf: 1 / 2600, cemetery: 1 / 900, grass: 1 / 4000 };
  for (let i = 0; i < data.aN.length && pts.length < cap * 1.4; i++) {
    const name = cls.area[data.aC[i]], ds = dens[name];
    if (!ds) continue;
    const o = data.aO[i], n = data.aN[i];
    const ring: Ring = []; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < n; k++) { const x = data.aV[(o + k) * 2] * qa, z = data.aV[(o + k) * 2 + 1] * qa; ring.push([x, z]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, d = Math.hypot(cx, cz);
    if (d > 11000 || (!inView(cx, cz) && d > 1500)) continue;
    // fewer, bigger trees far away
    const far = d > 4500 ? 0.35 : 1;
    const want = Math.min(4000, Math.round((x1 - x0) * (z1 - z0) * ds * far));
    for (let k = 0; k < want; k++) {
      const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0);
      if (pip(x, z, ring) && !isWater(x, z)) pts.push([x, z, far < 1 ? 1.6 : 1]);
    }
  }
  // keep the nearest when over budget
  pts.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
  pts.length = Math.min(pts.length, cap);
  const crown = new THREE.IcosahedronGeometry(2.8, 0).scale(1, 0.9, 1).translate(0, 5.8, 0);
  const trunk = new THREE.CylinderGeometry(0.28, 0.4, 4, 5).translate(0, 2, 0);
  const geo = mergeGeos([tint(trunk, 0x8a5a3b), tint(crown, 0xffffff)]);
  const greens = [0x6fae5a, 0x5fa052, 0x86b968, 0x7aa85a, 0x4f8f45, 0x9cc46a];
  const list = pts.map(([x, z, s]): Inst => { const k = s * r.range(0.8, 1.3); return [x, groundY(x, z) - 0.5, z, r() * 6, k, k * r.range(0.85, 1.2), k, r.pick(greens)]; });
  const m = instanced(geo, vc({ roughness: 1, flatShading: true }), list);
  m.userData.noOutline = true;
  group.add(m);
  return { count: list.length, tris: list.length * (geo.attributes.position.count / 3) };
}
export function pip(x: number, z: number, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// --- the street network as polylines, for parked cars and traffic ------------------------------------
/** A street (or cable car track, or pier) as a polyline, with its class. */
export interface Street { cls: string; pts: Ring }

function streetPolylines(data: CityData) {
  const out: Street[] = [];
  const cls = data.header.classes.street;
  for (let i = 0; i < data.sN.length; i++) {
    const pts: Ring = [];
    for (let k = data.sO[i]; k < data.sO[i + 1]; k++) pts.push([data.sV[k * 2], data.sV[k * 2 + 1]]);
    out.push({ cls: cls[data.sC[i]], pts });
  }
  return out;
}

// Parked cars along the near residential streets, and moving traffic on the big roads.
export function buildStreetCars(ctx: CityCtx, streets: Street[]) {
  const { group, updaters, quality } = ctx;
  const r = rng(99);
  const low = quality === 'low';
  const cap = low ? 600 : quality === 'high' ? 3600 : 2400;
  const parked: Inst[] = [];
  const carCols = [0xe8e4dc, 0x3d405b, 0xe63946, 0x8a9aa8, 0x457b9d, 0xffd166, 0x7fb59a, 0xc8b89a, 0xf4a261, 0xbde0fe];
  const near = streets.filter((s) => /residential|secondary/.test(s.cls));
  for (const s of near) {
    if (parked.length >= cap) break;
    for (let k = 0; k < s.pts.length - 1; k++) {
      const [ax, az] = s.pts[k], [bx, bz] = s.pts[k + 1];
      const L = Math.hypot(bx - ax, bz - az);
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, d = Math.hypot(mx, mz);
      if (d > 2600 || !inView(mx, mz) || L < 14) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L, off = s.cls === 'secondary' ? 5.4 : 3.9;
      for (let t = 6; t < L - 6; t += 6.2) {
        if (r() > 0.45) continue;
        const side = r() < 0.5 ? -1 : 1;
        const x = ax + ux * t - uz * off * side, z = az + uz * t + ux * off * side;
        if (isWater(x, z)) continue;
        parked.push([x, groundY(x, z), z, Math.atan2(ux, uz) + (r() < 0.5 ? Math.PI : 0), 1, 1, 1, r.pick(carCols)]);
      }
    }
  }
  const body = mergeGeos([
    boxGeo(-0.95, 0.35, -2.15, 0.95, 1.15, 2.15, 0xffffff),
    boxGeo(-0.85, 1.15, -1.2, 0.85, 1.8, 1.0, 0xa8c0d8),
    boxGeo(-0.98, 0.15, -1.6, 0.98, 0.55, -0.9, 0x2b2d42), boxGeo(-0.98, 0.15, 0.9, 0.98, 0.55, 1.6, 0x2b2d42),
  ]);
  const pm = instanced(body, vc({ roughness: 0.5 }), parked);
  pm.userData.noOutline = true;
  group.add(pm);

  // moving traffic: chain the big roads into long routes and run cars along them both ways
  const routes = streets.filter((s) => /motorway|primary|secondary/.test(s.cls) && s.pts.length >= 2).map((s) => {
    const lens = [0];
    for (let k = 1; k < s.pts.length; k++) lens.push(lens[k - 1] + Math.hypot(s.pts[k][0] - s.pts[k - 1][0], s.pts[k][1] - s.pts[k - 1][1]));
    const mid = s.pts[Math.floor(s.pts.length / 2)];
    return { ...s, lens, len: lens.at(-1)!, mid };
  }).filter((s) => s.len > 250 && Math.hypot(s.mid[0], s.mid[1]) < 5000 && inView(s.mid[0], s.mid[1]) && !s.pts.some(([x, z]) => isWater(x, z)));
  routes.sort((a, b) => b.len - a.len);
  routes.length = Math.min(routes.length, low ? 25 : 70);
  const count = Math.min(low ? 90 : 260, routes.length * 5);
  const cars: { R: (typeof routes)[number]; u: number; sp: number; col: number }[] = [];
  for (let i = 0; i < count; i++) {
    const R = routes[i % routes.length];
    cars.push({ R, u: r() * R.len, sp: r.range(9, 15) * (r() < 0.5 ? 1 : -1), col: r.pick(carCols) });
  }
  const moving = instanced(body.clone(), vc({ roughness: 0.5 }), cars.map((c): Inst => [0, 0, 0, 0, 1, 1, 1, c.col]));
  const lights = instanced(new THREE.BoxGeometry(2.4, 1.0, 5.2).translate(0, 0.9, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }), cars.map((c): Inst => [0, 0, 0, 0, 1, 1, 1, c.sp > 0 ? 0xfff2c8 : 0xff4030]));
  moving.userData.noOutline = lights.userData.noOutline = true;
  group.add(moving, lights);
  const m = new THREE.Matrix4(), qq = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(1.3, 1.3, 1.3), up = new THREE.Vector3(0, 1, 0);
  updaters.push((dt) => {
    cars.forEach((c, i) => {
      const R = c.R;
      c.u = (c.u + c.sp * dt + R.len) % R.len;
      let k = 1; while (k < R.lens.length - 1 && R.lens[k] < c.u) k++;
      const [ax, az] = R.pts[k - 1], [bx, bz] = R.pts[k];
      const seg = R.lens[k] - R.lens[k - 1] || 1, t = (c.u - R.lens[k - 1]) / seg;
      const ux = (bx - ax) / seg, uz = (bz - az) / seg, side = c.sp > 0 ? 1 : -1;
      const x = ax + (bx - ax) * t - uz * 2.6 * side, z = az + (bz - az) * t + ux * 2.6 * side;
      m.compose(p.set(x, groundY(x, z), z), qq.setFromAxisAngle(up, Math.atan2(ux, uz) + (side < 0 ? Math.PI : 0)), sc);
      moving.setMatrixAt(i, m); lights.setMatrixAt(i, m);
    });
    moving.instanceMatrix.needsUpdate = true; lights.instanceMatrix.needsUpdate = true;
  });
  return { lights, parked: parked.length, moving: cars.length };
}
function boxGeo(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number) { return tint(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color); }

// Pier decks over the water: OSM pier outlines raised a little above the bay.
export function buildPiers(ctx: CityCtx, data: CityData) {
  const acc = new Acc(false);
  const cls = data.header.classes, qa = data.header.quantum.area;
  const top = SEA + 3.2, col = C3(0xcdbba0), side = C3(0x9a8470);
  const wall = (ring: Ring) => {
    for (let k = 0; k < ring.length; k++) {
      const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length];
      const L = Math.hypot(bx - ax, bz - az); if (L < 0.1) continue;
      const n = [(bz - az) / L, 0, -(bx - ax) / L];
      acc.tri([ax, SEA - 1, az], [bx, SEA - 1, bz], [bx, top, bz], n, [side, side, side]);
      acc.tri([ax, SEA - 1, az], [bx, top, bz], [ax, top, az], n, [side, side, side]);
    }
  };
  for (let i = 0; i < data.aN.length; i++) {
    if (cls.area[data.aC[i]] !== 'pier') continue;
    const ring: Ring = []; let cx = 0, cz = 0;
    for (let k = data.aO[i]; k < data.aO[i + 1]; k++) { const x = data.aV[k * 2] * qa, z = data.aV[k * 2 + 1] * qa; ring.push([x, z]); cx += x; cz += z; }
    cx /= ring.length; cz /= ring.length;
    if (Math.hypot(cx, cz) > 9000 || !inView(cx, cz)) continue;
    flatRoof(acc, ring, top, col); wall(ring);
  }
  for (let i = 0; i < data.sN.length; i++) {
    if (cls.street[data.sC[i]] !== 'pier') continue;
    for (let k = data.sO[i]; k < data.sO[i + 1] - 1; k++) {
      const ax = data.sV[k * 2], az = data.sV[k * 2 + 1], bx = data.sV[k * 2 + 2], bz = data.sV[k * 2 + 3];
      const L = Math.hypot(bx - ax, bz - az); if (L < 0.5) continue;
      const nx = -(bz - az) / L * 2.5, nz = (bx - ax) / L * 2.5;
      const ring: Ring = [[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]];
      flatRoof(acc, ring, top - 0.4, col); wall(ring);
    }
  }
  if (acc.count) ctx.group.add(mesh(acc.geometry(), vc({ roughness: 0.9, side: THREE.DoubleSide })));
  void GROUND;
}
