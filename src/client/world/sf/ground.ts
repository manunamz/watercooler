// The SF skin's ground: the terrain from the elevation grid (fine near the tower, coarse far off),
// wearing a map painted from OpenStreetMap: parks, water, beaches, and the streets drawn on top.
// Map data © OpenStreetMap contributors (ODbL).

import * as THREE from 'three';
import { canvasTexture } from '../util';
import { demGrid, rawElev, surfaceY } from './geo';
import type { CityCtx } from './kit';
import type { CityData } from './data';

const AREA_COL: Record<string, string> = { park: '#9fd08a', wood: '#6fae5a', scrub: '#b8c47a', grass: '#a8d48e', beach: '#f6e6bc', water: '#5aa2c8', pier: '#cdbba0', golf: '#9ed88a', cemetery: '#b4d09c', pitch: '#8cca78', rock: '#c8bca8', parking: '#e4dccf' };
const STREET_W: Record<string, number> = { motorway: 20, primary: 16, secondary: 13, residential: 10, service: 5, pedestrian: 7, footway: 2, steps: 3, cable: 2.4, pier: 9 };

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

export function buildGround(ctx: CityCtx, data: CityData, low: boolean, high: boolean) {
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
