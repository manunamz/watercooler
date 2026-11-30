// Dresses the OpenStreetMap footprints by what they are and where they stand, so the data city reads
// as San Francisco instead of a sea of boxes: Victorians and Edwardians with bay windows, cornices,
// false fronts, stoops and gables in Painted Ladies pastels on the residential grids; red, jade and gold
// with pagoda caps and vertical signs in Chinatown; glass curtain walls with stone bases, setbacks and
// crowns downtown; brick warehouses with arched windows, loading doors and sawtooth roofs in SoMa and on
// the waterfront; stucco and tile in the Marina and the Presidio. Shopfronts and awnings on the
// commercial streets; water tanks, plant rooms and roof gardens on top.
//
// Every footprint, height and position comes from the data. Facades are a handful of tiling textures
// whose alpha marks what the building's paint (its vertex color) tints, so trim and windows stay white
// and glassy while the walls take the paint. Repeated details (bays, cornices, stoops, awnings, tanks,
// pagodas, signs) are instanced. Map data © OpenStreetMap contributors (ODbL).

import * as THREE from 'three';
import { gradientMap } from '../../toon.js';
import { canvasTexture, rng, tint, vc } from '../../util.js';
import { COMPOSE, groundY, inView, isWater, ll, toWorld } from './geo.js';
import { instanced, mergeGeos, type CityCtx, type Inst, type Ring, type Rng, type Vec } from './kit.js';
import type { CityData } from './data.js';
import type { Street } from './city.js';
import type { Exclusion } from './sites.js';

const hash = (i: number) => { let h = i | 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const pick = <T>(arr: readonly T[], u: number): T => arr[Math.floor(u * arr.length) % arr.length];

// --- palettes ---------------------------------------------------------------------------------------
const PAL = {
  victorian: [0xf4a6a6, 0x9fd3c7, 0xf6d28b, 0xb8a6e3, 0xf7b2d9, 0x8ec5e8, 0xc5e1a5, 0xffcf9e, 0xe8a0bf, 0xa3c4f3, 0xf9e79f, 0xa8e6cf, 0xffb7b2, 0xc7ceea, 0xf5c396, 0x9ad0ec],
  edwardian: [0xf1e3c8, 0xf0c9d0, 0xcfe6d4, 0xd2e2f0, 0xf6d5b4, 0xe2d4f0, 0xfde2c8, 0xf3e6a8, 0xd8ecd8, 0xf2d0c0],
  chinatown: [0xd0483a, 0xe8b4a0, 0xf3e4c6, 0x2f9a78, 0xf4c87a, 0xd98a6a, 0xc0392b, 0xfbe7c6],
  glass: [0x6fb0dc, 0x7fd0cc, 0x8fb8ec, 0x8ed8b8, 0xa4c4ec, 0x76a8d8, 0x98e0e4, 0x9fb0e8],
  stone: [0xf3d2b8, 0xe9c6a6, 0xf6e6cc, 0xdcae94, 0xf1bfae, 0xcfe0d4, 0xdcd2ec, 0xf6dca4, 0xe6b8a0, 0xc8dcec],
  brick: [0xc96f5a, 0xb85c48, 0xd98a6a, 0xa85a4a, 0xe0a07a, 0xc77d5f, 0xe8d8b0, 0xbcd6c4],
  stucco: [0xfbe3d0, 0xf6eeda, 0xdff0e8, 0xfde8b8, 0xf2d8e2, 0xdceaf5, 0xffe4c4, 0xe8f0d0],
  presidio: [0xfbf6ec, 0xf6efe0],
  civic: [0xf3ead8, 0xe8dcc6, 0xf6f0e4],
};
const TRIM = [0xffffff, 0xfff8ee, 0xfff8ee, 0xfff1dc, 0x3d405b, 0x7a3b4a, 0x2f6a5a, 0xfff8ee];
const ROOF = { victorian: [0x5a5a66, 0x6e5f6a, 0x8a5a4a, 0x4f6d8a, 0x6a6a72], tile: [0xc8553d, 0xd0663f, 0xb94e3a, 0xdb7a4a], flat: [0xd9cfc2, 0xc9bdae, 0xb9c4cc, 0xd6c2ae, 0xc6d0bc, 0xe0d0bc, 0xc0b6cc, 0xd8c8b8, 0xb8c0b0] };
const AWN = [0xe63946, 0x2a9d8f, 0xffd166, 0x457b9d, 0xff8a5b, 0x5b8def, 0xef476f, 0x06d6a0];

// --- facades: tiling textures, painted where alpha is opaque --------------------------------------
// Each painter draws one tile three ways: 'color' (the picture), 'mask' (white = the paint shows) and
// 'lit' (windows that glow at night).
const WIN = '#7f9fb6', WIN_HI = 'rgba(255,255,255,0.45)';
type Mode = 'color' | 'mask' | 'lit';
/** A facade tile, `w` by `h` meters, and how to draw it each way. */
interface Facade { w: number; h: number; draw(g: CanvasRenderingContext2D, S: number, mode: Mode, rnd: Rng): void }
function litFill(g: CanvasRenderingContext2D, mode: Mode, rnd: Rng) { if (mode !== 'lit') return null; const k = rnd(); return k < 0.5 ? null : k < 0.8 ? '#ffd27a' : '#ffe6b0'; }
const FACADES = {
  // two bays by two storeys of a Victorian: tall windows with hoods, belt courses, siding
  victorian: { w: 7.2, h: 7.0, draw(g, S, mode, rnd) {
    const paint = mode === 'mask' ? '#fff' : '#ffffff', trim = mode === 'mask' ? '#000' : '#fffaf2';
    g.fillStyle = mode === 'lit' ? '#000' : paint; g.fillRect(0, 0, S, S);
    if (mode === 'color') { g.fillStyle = 'rgba(0,0,0,0.05)'; for (let y = 0; y < S; y += 9) g.fillRect(0, y, S, 2); }
    for (let fy = 0; fy < 2; fy++) {
      const y0 = fy * 128;
      if (mode !== 'lit') { g.fillStyle = trim; g.fillRect(0, y0, S, 10); }
      for (let fx = 0; fx < 2; fx++) {
        const x = fx * 128 + 40, y = y0 + 28, w = 48, h = 86;
        if (mode === 'lit') { const c = litFill(g, mode, rnd); if (c) { g.fillStyle = c; g.fillRect(x, y, w, h); } continue; }
        g.fillStyle = trim; g.fillRect(x - 7, y - 7, w + 14, h + 12); g.fillRect(x - 12, y - 16, w + 24, 10);
        g.beginPath(); g.moveTo(x - 12, y - 16); g.lineTo(x + w / 2, y - 30); g.lineTo(x + w + 12, y - 16); g.fill();
        g.fillStyle = mode === 'mask' ? '#000' : WIN; g.fillRect(x, y, w, h);
        if (mode === 'color') { g.fillStyle = WIN_HI; g.fillRect(x + 6, y, 6, h); g.fillStyle = '#fffaf2'; g.fillRect(x, y + h * 0.48, w, 4); g.fillRect(x + w / 2 - 2, y, 4, h); }
      }
    }
    if (mode !== 'lit') { g.fillStyle = trim; g.fillRect(0, 0, 8, S); }
  } },
  // Edwardian apartments: paired windows with sills, belt courses
  apartment: { w: 12, h: 6.4, draw(g, S, mode, rnd) {
    const trim = mode === 'mask' ? '#000' : '#fffaf2';
    g.fillStyle = mode === 'lit' ? '#000' : '#fff'; g.fillRect(0, 0, S, S);
    for (let fy = 0; fy < 2; fy++) {
      const y0 = fy * 128;
      if (mode !== 'lit') { g.fillStyle = trim; g.fillRect(0, y0 + 118, S, 8); }
      for (let fx = 0; fx < 4; fx++) {
        const x = fx * 64 + 10, y = y0 + 26, w = 44, h = 70;
        if (mode === 'lit') { const c = litFill(g, mode, rnd); if (c) { g.fillStyle = c; g.fillRect(x, y, w, h); } continue; }
        g.fillStyle = trim; g.fillRect(x - 4, y - 4, w + 8, h + 8); g.fillRect(x - 7, y + h + 2, w + 14, 6);
        g.fillStyle = mode === 'mask' ? '#000' : WIN; g.fillRect(x, y, w / 2 - 2, h); g.fillRect(x + w / 2 + 2, y, w / 2 - 2, h);
        if (mode === 'color') { g.fillStyle = WIN_HI; g.fillRect(x + 4, y, 4, h); }
      }
    }
  } },
  // Chinatown: windows with red and jade balcony rails
  chinatown: { w: 12, h: 7, draw(g, S, mode, rnd) {
    g.fillStyle = mode === 'lit' ? '#000' : '#fff'; g.fillRect(0, 0, S, S);
    for (let fy = 0; fy < 2; fy++) for (let fx = 0; fx < 4; fx++) {
      const x = fx * 64 + 12, y = fy * 128 + 24, w = 40, h = 64;
      if (mode === 'lit') { const k = rnd(); if (k > 0.45) { g.fillStyle = k < 0.7 ? '#ffb070' : '#ffd27a'; g.fillRect(x, y, w, h); } continue; }
      g.fillStyle = mode === 'mask' ? '#000' : '#fff3dc'; g.fillRect(x - 4, y - 4, w + 8, h + 8);
      g.fillStyle = mode === 'mask' ? '#000' : WIN; g.fillRect(x, y, w, h);
      g.fillStyle = mode === 'mask' ? '#000' : (fy % 2 ? '#2f8a6a' : '#c9473a'); g.fillRect(fx * 64 + 4, y + h - 12, 56, 7); g.fillRect(fx * 64 + 4, y + h + 18, 56, 8);
      for (let k = 0; k < 7; k++) g.fillRect(fx * 64 + 6 + k * 8, y + h - 8, 3, 28);
    }
  } },
  // glass curtain wall: tinted panels between silver mullions and spandrels
  curtain: { w: 12, h: 14, draw(g, S, mode, rnd) {
    g.fillStyle = mode === 'lit' ? '#000' : mode === 'mask' ? '#fff' : '#eef4f8'; g.fillRect(0, 0, S, S);
    if (mode === 'color') { const gr = g.createLinearGradient(0, 0, S, S); gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0.2)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
    for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) if (mode === 'lit' && rnd() > 0.45) { g.fillStyle = rnd() < 0.6 ? '#ffe6b0' : '#cfe4ff'; g.fillRect(fx * 64 + 6, fy * 64 + 6, 52, 50); }
    if (mode === 'lit') return;
    g.fillStyle = mode === 'mask' ? '#000' : '#f4f6f8';
    for (let x = 0; x < S; x += 64) g.fillRect(x, 0, 7, S);
    for (let x = 32; x < S; x += 64) g.fillRect(x, 0, 2, S);
    g.fillStyle = mode === 'mask' ? '#000' : '#dfe6ec';
    for (let y = 0; y < S; y += 64) g.fillRect(0, y + 56, S, 8);
  } },
  // punched windows in stone between pilasters (vertical banding), three storeys a tile
  stone: { w: 10.5, h: 10.5, draw(g, S, mode, rnd) {
    g.fillStyle = mode === 'lit' ? '#000' : '#fff'; g.fillRect(0, 0, S, S);
    const B = S / 3;
    for (let fy = 0; fy < 3; fy++) for (let fx = 0; fx < 3; fx++) {
      const x = fx * B + 18, y = fy * B + 14, w = B - 36, h = B - 30;
      if (mode === 'lit') { const c = litFill(g, mode, rnd); if (c) { g.fillStyle = c; g.fillRect(x, y, w, h); } continue; }
      g.fillStyle = mode === 'mask' ? '#000' : '#a9c8dc'; g.fillRect(x, y, w, h);
      if (mode === 'color') { g.fillStyle = WIN_HI; g.fillRect(x + 5, y, 6, h); g.fillStyle = '#fffaf2'; g.fillRect(x + w / 2 - 1.5, y, 3, h); }
      g.fillStyle = mode === 'mask' ? '#000' : '#fffaf2'; g.fillRect(x - 4, y + h, w + 8, 6);
    }
    if (mode === 'color') { g.fillStyle = 'rgba(0,0,0,0.07)'; for (let fx = 0; fx < 3; fx++) g.fillRect(fx * B, 0, 7, S); }
  } },
  // brick warehouse: coursing and tall arched windows with white frames
  brick: { w: 12, h: 9, draw(g, S, mode, rnd) {
    g.fillStyle = mode === 'lit' ? '#000' : '#fff'; g.fillRect(0, 0, S, S);
    if (mode === 'color') { g.fillStyle = 'rgba(80,30,20,0.12)'; for (let y = 0; y < S; y += 8) { g.fillRect(0, y, S, 1.5); for (let x = (y / 8) % 2 ? 0 : 8; x < S; x += 16) g.fillRect(x, y, 1.5, 8); } }
    for (let fy = 0; fy < 2; fy++) for (let fx = 0; fx < 3; fx++) {
      const x = fx * 85 + 22, y = fy * 128 + 30, w = 42, h = 76;
      if (mode === 'lit') { const k = rnd(); if (k > 0.55) { g.fillStyle = '#ffcf8a'; g.fillRect(x, y, w, h); } continue; }
      g.fillStyle = mode === 'mask' ? '#000' : '#fffaf2'; g.beginPath(); g.moveTo(x - 6, y + h + 6); g.lineTo(x - 6, y + 10); g.arc(x + w / 2, y + 10, w / 2 + 6, Math.PI, 0); g.lineTo(x + w + 6, y + h + 6); g.fill();
      g.fillStyle = mode === 'mask' ? '#000' : '#4f6274'; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + 10); g.arc(x + w / 2, y + 10, w / 2, Math.PI, 0); g.lineTo(x + w, y + h); g.fill();
      if (mode === 'color') { g.fillStyle = '#fffaf2'; for (let k = 1; k < 4; k++) g.fillRect(x, y + 10 + k * 16, w, 2); g.fillRect(x + w / 2 - 1, y, 2, h); }
    }
  } },
  // stucco with shuttered windows (the Marina, the Presidio)
  stucco: { w: 8, h: 6.4, draw(g, S, mode, rnd) {
    g.fillStyle = mode === 'lit' ? '#000' : '#fff'; g.fillRect(0, 0, S, S);
    for (let fy = 0; fy < 2; fy++) for (let fx = 0; fx < 2; fx++) {
      const x = fx * 128 + 44, y = fy * 128 + 34, w = 40, h = 56;
      if (mode === 'lit') { const c = litFill(g, mode, rnd); if (c) { g.fillStyle = c; g.fillRect(x, y, w, h); } continue; }
      g.fillStyle = mode === 'mask' ? '#000' : '#fffaf2'; g.fillRect(x - 4, y - 4, w + 8, h + 8);
      g.fillStyle = mode === 'mask' ? '#000' : WIN; g.fillRect(x, y, w, h);
      g.fillStyle = mode === 'mask' ? '#000' : (fx ? '#4f7f6a' : '#3d5a80'); g.fillRect(x - 22, y, 16, h); g.fillRect(x + w + 6, y, 16, h);
    }
  } },
  // ground-floor shopfront: a painted sign band over big display windows and a door
  shop: { w: 10, h: 4.4, draw(g, S, mode, rnd) {
    g.fillStyle = mode === 'lit' ? '#000' : '#fff'; g.fillRect(0, 0, S, S);
    for (let k = 0; k < 2; k++) {
      const x = k * 128 + 8;
      if (mode === 'lit') { if (rnd() > 0.3) { g.fillStyle = '#ffe2a8'; g.fillRect(x + 4, 74, 84, 150); } continue; }
      g.fillStyle = mode === 'mask' ? '#000' : '#fffaf2'; g.fillRect(x, 66, 112, 170);
      g.fillStyle = mode === 'mask' ? '#000' : '#a9d6f5'; g.fillRect(x + 4, 74, 80, 150);
      g.fillStyle = mode === 'mask' ? '#000' : '#5a4a44'; g.fillRect(x + 90, 92, 18, 144);
      if (mode === 'color') { g.fillStyle = WIN_HI; g.fillRect(x + 12, 74, 8, 150); g.fillStyle = '#fffaf2'; g.fillRect(x + 42, 74, 3, 150); }
      g.fillStyle = mode === 'mask' ? '#000' : '#fffaf2'; g.fillRect(x + 20, 24, 80, 26);
    }
  } },
  // warehouse ground floor: roll-up loading doors
  loading: { w: 12, h: 4.8, draw(g, S, mode, rnd) {
    g.fillStyle = mode === 'lit' ? '#000' : '#fff'; g.fillRect(0, 0, S, S);
    if (mode === 'lit') { if (rnd() > 0.5) { g.fillStyle = '#ffcf8a'; g.fillRect(150, 90, 60, 50); } return; }
    if (mode === 'color') { g.fillStyle = 'rgba(80,30,20,0.12)'; for (let y = 0; y < S; y += 8) g.fillRect(0, y, S, 1.5); }
    g.fillStyle = mode === 'mask' ? '#000' : '#b8c0c8'; g.fillRect(20, 60, 110, 196);
    if (mode === 'color') { g.fillStyle = 'rgba(0,0,0,0.12)'; for (let y = 64; y < 256; y += 12) g.fillRect(20, y, 110, 3); }
    g.fillStyle = mode === 'mask' ? '#000' : '#4f6274'; g.fillRect(150, 90, 60, 50);
    g.fillStyle = mode === 'mask' ? '#000' : '#fffaf2'; g.fillRect(146, 140, 68, 5);
  } },
} satisfies Record<string, Facade>;
type FacadeKind = keyof typeof FACADES;

function facadeTextures(kind: FacadeKind, seed: number) {
  const f = FACADES[kind], S = 256;
  const map = canvasTexture(S, S, (g) => {
    f.draw(g, S, 'color', rng(seed));
    const m = document.createElement('canvas'); m.width = m.height = S;
    const mg = m.getContext('2d')!; f.draw(mg, S, 'mask', rng(seed));
    const img = g.getImageData(0, 0, S, S), mk = mg.getImageData(0, 0, S, S).data;
    for (let i = 0; i < S * S; i++) img.data[i * 4 + 3] = mk[i * 4] > 127 ? 255 : 160;
    g.putImageData(img, 0, 0);
  });
  const lit = canvasTexture(S, S, (g) => f.draw(g, S, 'lit', rng(seed + 1)));
  for (const t of [map, lit]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.premultiplyAlpha = false; }
  return { map, lit, w: f.w, h: f.h };
}

// A toon material whose map's alpha says where the vertex color (the building's paint) applies.
function paintedMaterial(tex: ReturnType<typeof facadeTextures>) {
  const m = new THREE.MeshToonMaterial({ map: tex.map, gradientMap: gradientMap(), vertexColors: true, emissive: 0xffffff, emissiveMap: tex.lit, emissiveIntensity: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', '#ifdef USE_MAP\n  vec4 sampledDiffuseColor = texture2D( map, vMapUv );\n  float paintMask = step( 0.8, sampledDiffuseColor.a );\n  diffuseColor.rgb *= sampledDiffuseColor.rgb;\n#else\n  float paintMask = 1.0;\n#endif')
      .replace('#include <color_fragment>', '#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\n  diffuseColor.rgb *= mix( vec3( 1.0 ), vColor.rgb, paintMask );\n#endif\n  diffuseColor.a = 1.0;');
  };
  m.customProgramCacheKey = () => 'sf-painted';
  m.userData.outlineParameters = { visible: false };
  return m;
}

// --- neighborhoods ------------------------------------------------------------------------------------
function neighborhoods() {
  const box = (s: number, w: number, n: number, e: number) => { const [x0, z1] = ll(s, w), [x1, z0] = ll(n, e); return { x0, x1, z0, z1 }; };
  const inB = (b: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
  const B = {
    chinatown: box(37.7900, -122.4087, 37.7975, -122.4043),
    fidi: box(37.7880, -122.4050, 37.7990, -122.3880),
    marina: box(37.7985, -122.4475, 37.8080, -122.4290),
    presidio: box(37.7870, -122.4850, 37.8110, -122.4475),
    marin: box(37.8180, -122.6400, 37.9400, -122.4500),
  };
  // Market Street, from the Ferry Building to Van Ness: south-east of it is SoMa
  const [mx0, mz0] = ll(37.7955, -122.3937), [mx1, mz1] = ll(37.7752, -122.4192);
  const soma = (x: number, z: number) => ((mx1 - mx0) * (z - mz0) - (mz1 - mz0) * (x - mx0)) < 0 && z > mz0 - 400;
  return (x: number, z: number) => {
    if (inB(B.chinatown, x, z)) return 'chinatown';
    if (inB(B.marin, x, z)) return 'marin';
    if (inB(B.presidio, x, z)) return 'presidio';
    if (inB(B.marina, x, z)) return 'marina';
    if (inB(B.fidi, x, z)) return 'fidi';
    if (soma(x, z)) return 'soma';
    return 'residential';
  };
}
export const _test = { neighborhoods };

// --- streets, for which side is the front and which streets have shops ------------------------------
function streetIndex(streets: Street[]) {
  const C = 40, cells = new Map<number, [number, number, number, number, boolean][]>();
  const key = (i: number, j: number) => i * 100003 + j;
  for (const s of streets) {
    if (!/motorway|primary|secondary|residential|service|pedestrian/.test(s.cls)) continue;
    const shop = /primary|secondary/.test(s.cls);
    for (let k = 1; k < s.pts.length; k++) {
      const a = s.pts[k - 1], b = s.pts[k];
      const i0 = Math.floor(Math.min(a[0], b[0]) / C), i1 = Math.floor(Math.max(a[0], b[0]) / C), j0 = Math.floor(Math.min(a[1], b[1]) / C), j1 = Math.floor(Math.max(a[1], b[1]) / C);
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) continue;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const kk = key(i, j); if (!cells.has(kk)) cells.set(kk, []); cells.get(kk)!.push([a[0], a[1], b[0], b[1], shop]); }
    }
  }
  return (x: number, z: number) => {
    let best = 1e9, shop = false;
    const i = Math.floor(x / C), j = Math.floor(z / C);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const list = cells.get(key(i + di, j + dj)); if (!list) continue;
      for (const [ax, az, bx, bz, sh] of list) {
        const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
        const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
        if (d < best) { best = d; shop = sh; }
      }
    }
    return { d: best, shop };
  };
}

// --- geometry accumulator ---------------------------------------------------------------------------
class Acc {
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
const C3 = (hex: THREE.ColorRepresentation, f = 1): [number, number, number] => { const c = new THREE.Color(hex); return [c.r * f, c.g * f, c.b * f]; };
const UP: Vec = [0, 1, 0];

// walls of a ring from y0 to y1, with uvs tiling `tex` (tile tw x th meters), starting at perimeter u0
function walls(acc: Acc, ring: Ring, y0: number, y1: number, vBase: number, tw: number, th: number, col: Vec, u0 = 0, ao = true) {
  let area = 0; for (let k = 0; k < ring.length; k++) { const [x1, z1] = ring[k], [x2, z2] = ring[(k + 1) % ring.length]; area += x1 * z2 - x2 * z1; }
  const sign = Math.sign(area) || 1;
  const cTop = col, cBot = ao ? col.map((v) => v * 0.8) : col;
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
function flatRoof(acc: Acc, ring: Ring, y: number, col: Vec) {
  let tris;
  try { tris = THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []); } catch { return; }
  for (const [a, b, c] of tris) {
    let A = [ring[a][0], y, ring[a][1]], B = [ring[b][0], y, ring[b][1]], Cc = [ring[c][0], y, ring[c][1]];
    if ((B[2] - A[2]) * (Cc[0] - A[0]) - (B[0] - A[0]) * (Cc[2] - A[2]) < 0) [B, Cc] = [Cc, B];
    acc.tri(A, B, Cc, UP, [col, col, col]);
  }
}
/** A footprint's minimum-area oriented rectangle: its corners, its long axis (ux, uz), size and center. */
interface Obb { ring: Ring; ux: number; uz: number; len: number; wid: number; cx: number; cz: number }
function obb(ring: Ring): Obb | null {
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
function face(acc: Acc, a: Vec, b: Vec, c: Vec, col: Vec) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
  const l = Math.hypot(...n) || 1; n = n.map((v) => v / l);
  acc.tri(a, b, c, n, [col, col, col]);
}
// a pitched roof over an oriented rectangle, ridge along `along` ('len' or 'wid'); hip = true slopes the ends too
function pitched(acc: Acc, o: Obb, y: number, colHex: number, rise: number, hip = false) {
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
function sawtooth(acc: Acc, o: Obb, y: number, colHex: number) {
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
const shrink = (ring: Ring, f: number): Ring => { let cx = 0, cz = 0; for (const [x, z] of ring) { cx += x; cz += z; } cx /= ring.length; cz /= ring.length; return ring.map(([x, z]) => [cx + (x - cx) * f, cz + (z - cz) * f]); };

// --- instanced details -----------------------------------------------------------------------------------
function detailGeos() {
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number) => tint(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), c);
  // a bay window: unit box out from the wall (+z), its glass in two storeys, painted by instance color
  // a bay window: a unit box out from the wall (+z), drawn with the facade's own painted material so
  // its windows and trim come from the texture and its paint from the instance color
  const bay = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0.5);
  const cornice = bx(-0.5, 0, 0, 0.5, 1, 1, 0xffffff);
  const stoop = mergeGeos([bx(-0.5, 0, 0, 0.5, 0.5, 1, 0xffffff), bx(-0.5, 0.5, 0, 0.5, 1, 0.5, 0xffffff)]);
  const awning = mergeGeos([place2(tint(new THREE.BoxGeometry(1, 0.08, 1), 0xffffff), 0, 0, 0.5, -0.38), bx(-0.5, -0.36, 0.96, 0.5, -0.2, 1.0, 0xffffff)]);
  const tank = mergeGeos([
    bx(-0.4, 0, -0.4, 0.4, 0.6, 0.4, 0x3a2e26),
    tint(new THREE.CylinderGeometry(0.5, 0.5, 0.9, 8, 1, true).translate(0, 1.05, 0), 0x9a7048),
    tint(new THREE.ConeGeometry(0.56, 0.4, 8).translate(0, 1.7, 0), 0x6a5040),
  ]);
  const hvac = bx(-0.5, 0, -0.5, 0.5, 1, 0.5, 0xffffff);
  const pagoda = mergeGeos([bx(-0.56, 0, -0.56, 0.56, 0.12, 0.56, 0xc9473a), tint(new THREE.ConeGeometry(0.72, 0.55, 4).rotateY(Math.PI / 4).translate(0, 0.38, 0), 0x2f9a78), tint(new THREE.CylinderGeometry(0.03, 0.03, 0.25, 4).translate(0, 0.75, 0), 0xe9c46a)]);
  const sign = bx(-0.5, 0, 0, 0.5, 1, 1, 0xffffff);
  return { bay, cornice, stoop, awning, tank, hvac, pagoda, sign };
}
function place2(g: THREE.BufferGeometry, x: number, y: number, z: number, rx: number) { g.rotateX(rx); g.translate(x, y, z); return g; }

// --- main ---------------------------------------------------------------------------------------------
type DetailKind = keyof ReturnType<typeof detailGeos>;

export function buildDressedBuildings(ctx: CityCtx, data: CityData, excl: Exclusion[], streets: Street[], { isExcluded }: { isExcluded: (x: number, z: number, excl: Exclusion[]) => boolean }) {
  const { group, night, quality } = ctx;
  const low = quality === 'low', high = quality === 'high';
  const NEAR = low ? 900 : high ? 2600 : 1900;
  const q = data.header.quantum.building, BC = data.header.classes.building;
  const hood = neighborhoods(), street = streetIndex(streets);
  const kinds: FacadeKind[] = ['victorian', 'apartment', 'chinatown', 'curtain', 'stone', 'brick', 'stucco', 'shop', 'loading'];
  const accs = Object.fromEntries(kinds.map((k) => [k, new Acc()]));
  const roofs = new Acc(false);
  const texs = Object.fromEntries(kinds.map((k, i) => [k, facadeTextures(k, 11 + i * 7)]));
  const D: Record<DetailKind, Inst[]> = { bay: [], cornice: [], stoop: [], awning: [], tank: [], hvac: [], pagoda: [], sign: [] };
  const capOn = (wx: number, wz: number) => { const dd = Math.hypot(wx, wz) || 1; return wz < -0.05 * dd || (wx < 0 && wz < 0.45 * dd); };
  const add = (k: DetailKind, x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number, col?: number) => D[k].push([x, y, z, ry, sx, sy, sz, col]);
  let built = 0;

  for (let i = 0; i < data.bN.length; i++) {
    const n = data.bN[i], o = data.bO[i];
    let ring: Ring = [], cx = 0, cz = 0;
    for (let k = 0; k < n; k++) { const x = data.bV[(o + k) * 2] * q, z = data.bV[(o + k) * 2 + 1] * q; ring.push([x, z]); cx += x; cz += z; }
    cx /= n; cz /= n;
    const d = Math.hypot(cx, cz);
    if (d > 350 && !inView(cx, cz)) continue;
    if (isExcluded(cx, cz, excl)) continue;
    const cls = BC[data.bC[i] & 15];
    const u1 = hash(i * 3 + 1), u2 = hash(i * 7 + 2), u3 = hash(i * 13 + 5), u4 = hash(i * 17 + 9);
    let h = data.bH[i] / 10 * COMPOSE.heights;
    if (low && ((h < 9 && d > 2200) || (d > 7000 && h < 25))) continue;
    if (!high && h < 4.5 && d > 3500) continue;
    if (isWater(cx, cz) && h < 3) continue;
    let fp = 0; for (let k = 0; k < n; k++) { const [x1, z1] = ring[k], [x2, z2] = ring[(k + 1) % n]; fp += x1 * z2 - x2 * z1; } fp = Math.abs(fp / 2);
    if (fp < 1) continue;
    const area = hood(cx, cz);
    const near = d < NEAR, mid = d < 3600;

    // what kind of building, in this part of town
    let style;
    const tall = h >= 40;
    if (cls === 'church' || cls === 'civic') style = tall ? 'tower' : 'civic';
    else if (area === 'chinatown') style = tall ? 'tower' : 'chinatown';
    else if (tall) style = 'tower';
    else if (area === 'presidio') style = 'presidio';
    else if (area === 'marina' || area === 'marin') style = fp < 600 ? 'stucco' : 'apartment';
    else if (area === 'soma' || area === 'fidi' || cls === 'industrial') style = (cls === 'industrial' || fp > 700 || u1 < 0.45) && h < 26 ? 'warehouse' : 'midrise';
    else if (cls === 'small') style = 'shed';
    else style = (fp < 330 && h < 17) ? 'victorian' : h < 30 ? 'edwardian' : 'midrise';
    // houses in a row vary a little in height, so the row has a skyline
    if (style === 'victorian' || style === 'stucco') h = Math.max(5, h + (u2 - 0.5) * 3.2);
    const [wx, wz] = toWorld(cx, cz);
    if (d < COMPOSE.capRange && capOn(wx, wz)) { const k = 0.6 * (COMPOSE.capBase + COMPOSE.capSlope * d), m = k / 1.5; if (h > k) h = k + m * (1 - Math.exp(-(h - k) / m)); }

    // ground and height
    let gmin = Infinity;
    for (let k = 0; k < n; k += Math.max(1, Math.floor(n / 8))) gmin = Math.min(gmin, groundY(ring[k][0], ring[k][1]));
    const gc = groundY(cx, cz); gmin = Math.min(gmin, gc);
    const y0 = gmin - 2, top = gc + h;
    const ob = obb(ring);
    if (!ob) continue;
    if (!mid && n > 4) ring = ob.ring;

    // the front: the side of the oriented box nearest a street
    let front: { x: number; z: number; ox: number; oz: number; w: number; ry: number; d: number; shop: boolean } | null = null;
    if (near || style === 'victorian') {
      let best = 1e9;
      for (const s of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const hl = s[0] ? ob.len / 2 : ob.wid / 2, fw = s[0] ? ob.wid : ob.len;
        const ox = s[0] * ob.ux - s[1] * ob.uz, oz = s[0] * ob.uz + s[1] * ob.ux; // outward direction
        const mx = ob.cx + ox * hl, mz = ob.cz + oz * hl;
        const st = street(mx + ox * 3, mz + oz * 3);
        if (st.d < best) { best = st.d; front = { x: mx, z: mz, ox, oz, w: fw, ry: Math.atan2(ox, oz), d: st.d, shop: st.shop }; }
      }
    }
    const shopfront = near && front && front.d < 16 && front.shop && h > 6 && h < 80 && ['victorian', 'edwardian', 'midrise', 'chinatown', 'apartment', 'stucco'].includes(style);

    // walls (a shop or loading band on the ground floor when it has one)
    const paintOf = (pal: readonly number[]) => C3(pick(pal, u3), 0.96 + u4 * 0.06);
    let kind: FacadeKind, col: Vec, rise = 0, roofKind = 'flat', roofCol = pick(ROOF.flat, u4);
    switch (style) {
      case 'victorian': kind = 'victorian'; col = paintOf(PAL.victorian); roofKind = u1 < 0.5 ? 'gable' : 'flat'; roofCol = pick(ROOF.victorian, u4); break;
      case 'edwardian': kind = 'apartment'; col = paintOf(PAL.edwardian); break;
      case 'chinatown': kind = 'chinatown'; col = paintOf(PAL.chinatown); break;
      case 'tower': kind = u1 < 0.62 ? 'curtain' : 'stone'; col = kind === 'curtain' ? paintOf(PAL.glass) : paintOf(PAL.stone); break;
      case 'midrise': kind = u1 < 0.25 ? 'curtain' : 'stone'; col = kind === 'curtain' ? paintOf(PAL.glass) : paintOf(PAL.stone); break;
      case 'warehouse': kind = 'brick'; col = paintOf(PAL.brick); roofKind = fp > 900 && h < 16 && u2 < 0.55 ? 'saw' : 'flat'; break;
      case 'stucco': kind = 'stucco'; col = paintOf(PAL.stucco); roofKind = 'tile'; roofCol = pick(ROOF.tile, u4); break;
      case 'presidio': kind = 'stucco'; col = paintOf(PAL.presidio); roofKind = 'tile'; roofCol = pick(ROOF.tile, u4); break;
      case 'civic': kind = 'stone'; col = paintOf(PAL.civic); roofKind = cls === 'church' ? 'gable' : 'flat'; roofCol = 0x6a6a72; break;
      default: kind = 'stucco'; col = paintOf(PAL.stucco); roofKind = 'gable'; roofCol = pick(ROOF.victorian, u4);
    }
    const tex = texs[kind];
    const baseH = shopfront ? 4.4 : (style === 'warehouse' && near ? 4.8 : (style === 'tower' && near ? 9 : 0));
    const parapet = roofKind === 'flat' && h > 7 ? (style === 'victorian' ? 0 : 0.9) : 0;
    const roofY = top - parapet;
    if (baseH > 0 && baseH < h - 2) {
      const bt = shopfront ? texs.shop : style === 'warehouse' ? texs.loading : texs.stone;
      const bcol = style === 'tower' ? paintOf(PAL.stone) : col;
      walls(accs[shopfront ? 'shop' : style === 'warehouse' ? 'loading' : 'stone'], ring, y0, gc + baseH, gc - 0.2, bt.w, bt.h, bcol);
      void bt;
    }
    const wy0 = baseH > 0 && baseH < h - 2 ? gc + baseH : y0;
    // towers: a setback near the top for the tall ones, and a crown
    if (style === 'tower' && h > 70 && mid && fp > 400) {
      const hb = gc + h * (0.55 + u2 * 0.2);
      walls(accs[kind], ring, wy0, hb, gc, tex.w, tex.h, col);
      const up = shrink(ring, 0.8);
      flatRoof(roofs, ring, hb, C3(0xd8d0c4));
      walls(accs[kind], up, hb, top, gc, tex.w, tex.h, col, 0, false);
      if (h > 95) {
        const cr = shrink(ring, 0.55), crH = Math.min(12, h * 0.07);
        walls(accs.stone, cr, top, top + crH, top, texs.stone.w, texs.stone.h, paintOf(PAL.stone), 0, false);
        flatRoof(roofs, cr, top + crH, C3(0xe8e0d4));
        if (u3 < 0.3) add('hvac', cx, top + crH, cz, 0, 0.6, 14, 0.6, 0xe8e4dc);
      }
      flatRoof(roofs, up, top - 0.6, C3(roofCol));
    } else {
      walls(accs[kind], ring, wy0, top, gc, tex.w, tex.h, col);
      if (roofKind === 'gable' && ob.len * ob.wid < 600) pitched(roofs, { ...ob, len: ob.len + 0.6, wid: ob.wid + 0.6 }, top, roofCol, Math.min(4.8, ob.wid * 0.45));
      else if (roofKind === 'tile' && ob.len * ob.wid < 1500) pitched(roofs, { ...ob, len: ob.len + 0.8, wid: ob.wid + 0.8 }, top, roofCol, Math.min(4, ob.wid * 0.32), true);
      else if (roofKind === 'saw' && mid) { flatRoof(roofs, ring, top, C3(roofCol)); sawtooth(roofs, ob, top, 0xc8c2b8); }
      else flatRoof(roofs, ring, roofY, C3(roofCol));
      // a cornice: a slightly wider band capping the walls, in trim or a darker shade of the paint
      if (roofKind === 'flat' && d < NEAR * 1.5 && fp > 60 && style !== 'victorian') {
        const cap = shrink(ring, 1 + 0.9 / Math.sqrt(fp));
        const cc = style === 'chinatown' ? C3(0xc9473a) : style === 'warehouse' ? col.map((v) => v * 0.78) : u2 < 0.6 ? C3(0xfff6ea) : col.map((v) => v * 0.85);
        walls(roofs, cap, top - 0.9, top + 0.15, 0, 1, 1, cc, 0, false);
        if (h > 20 && near) walls(roofs, shrink(ring, 1 + 0.5 / Math.sqrt(fp)), gc + Math.min(h * 0.3, 12), gc + Math.min(h * 0.3, 12) + 0.5, 0, 1, 1, cc, 0, false);
      }
      rise = 1;
    }
    void rise;

    // roof life: tanks on the older mid-rises, plant rooms, a garden now and then
    if (near && roofKind !== 'gable' && roofKind !== 'tile') {
      if ((style === 'edwardian' || style === 'midrise' || style === 'warehouse') && u4 < 0.38 && fp > 200) add('tank', ob.cx + ob.ux * ob.len * 0.2, roofY, ob.cz + ob.uz * ob.len * 0.2, u1 * 6, 3.2, 3.2, 3.2);
      if ((style === 'midrise' || style === 'tower' || style === 'edwardian') && fp > 250) add('hvac', ob.cx - ob.ux * ob.len * 0.15, roofY, ob.cz - ob.uz * ob.len * 0.15, Math.atan2(ob.ux, ob.uz), Math.min(8, ob.wid * 0.4), 2.6, Math.min(6, ob.len * 0.3), pick([0xd8d4cc, 0xc8ccd0, 0xe0d8c8], u2));
      if (u2 < 0.22 && fp > 250 && style !== 'tower') flatRoof(roofs, shrink(ring, 0.55), roofY + 0.25, C3(pick([0x7fb86a, 0x92c47a, 0x6fa85a], u3)));
      else if (u2 < 0.34 && fp > 250) flatRoof(roofs, shrink(ring, 0.5), roofY + 0.2, C3(0xc69c6d));
      if ((style === 'midrise' || style === 'tower' || style === 'edwardian') && fp > 500 && u3 > 0.55) {
        // a penthouse, set back from the parapet, in the building's own facade
        const ph = shrink(ring, 0.42);
        walls(accs[kind], ph, roofY, roofY + 3.6, roofY, tex.w, tex.h, col, 0, false);
        flatRoof(roofs, ph, roofY + 3.6, C3(pick(ROOF.flat, u1)));
      }
      if ((style === 'midrise' || style === 'tower' || style === 'warehouse') && fp > 400 && u1 > 0.5) add('hvac', ob.cx + ob.ux * ob.len * 0.25 + ob.uz * ob.wid * 0.2, roofY, ob.cz + ob.uz * ob.len * 0.25 - ob.ux * ob.wid * 0.2, Math.atan2(ob.ux, ob.uz), 2.4, 1.8, 2.4, 0xc8ccd0);
      if (style === 'victorian' && u3 < 0.15) flatRoof(roofs, shrink(ring, 0.5), roofY + 0.15, C3(0x5b7fa8));
    }

    // the street face
    if (front && near) {
      const fw = Math.min(front.w, 14);
      const at = (s: number, out: number) => [front.x + front.ox * out - front.oz * s * 1, front.z + front.oz * out + front.ox * s * 1];
      // the sideways direction along the front: perpendicular to outward
      const sx = -front.oz, sz = front.ox;
      const along = (s: number, out: number) => [front.x + front.ox * out + sx * s, front.z + front.oz * out + sz * s];
      void at;
      if (style === 'victorian') {
        const trim = pick(TRIM, u1 * 0.7 + u4 * 0.3);
        if (fw > 4.5 && h > 6) { const [bx, bz] = along(-fw * 0.18, 0); const bw = Math.min(3.6, fw * 0.48); add('bay', bx, gc + (shopfront ? 4.4 : 1.4), bz, front.ry, bw, Math.max(2, top - gc - (shopfront ? 5.4 : 2.4)), 0.95, pick(PAL.victorian, u3)); }
        if (roofKind === 'flat') {
          // a false front: the facade rises above the roof, capped by a cornice
          add('sign', front.x, top - 0.1, front.z, front.ry, fw + 0.2, 1.5, 0.3, pick(PAL.victorian, u3));
          add('cornice', front.x, top + 1.2, front.z, front.ry, fw + 0.5, 0.9, 0.7, trim);
        } else add('cornice', front.x, top - 0.6, front.z, front.ry, fw + 0.3, 0.6, 0.5, trim);
        if (!shopfront) { const [sx2, sz2] = along(fw * 0.3, 0); add('stoop', sx2, gc - 0.3, sz2, front.ry, 1.6, 1.6, 1.8, pick([0xfff8ee, 0xe8e0d4, 0xd8c8b0], u2)); }
      } else if (style === 'edwardian' || style === 'apartment') {
        add('cornice', front.x, top - 0.1, front.z, front.ry, fw + 0.6, 1.0, 0.8, pick(TRIM, u1));
        if (fw > 7 && u3 < 0.6) for (const s of [-0.3, 0.3]) { const [bx, bz] = along(fw * s, 0); add('bay', bx, gc + (shopfront ? 4.4 : 1.2), bz, front.ry, Math.min(3, fw * 0.25), top - gc - (shopfront ? 5.2 : 2.2), 0.85, col ? new THREE.Color(...col).getHex() : 0xffffff); }
      } else if (style === 'chinatown') {
        add('cornice', front.x, top - 0.2, front.z, front.ry, fw + 0.6, 0.9, 0.8, 0xc9473a);
        if (u1 < 0.2) add('pagoda', ob.cx, top, ob.cz, Math.atan2(ob.ux, ob.uz), Math.min(ob.wid, 14), Math.min(ob.len, ob.wid) * 0.9, Math.min(ob.len, 14), 0xffffff);
        if (u2 < 0.75) { const [sx2, sz2] = along(fw * (u3 - 0.5) * 0.7, 0.4); add('sign', sx2, gc + 4.5, sz2, front.ry + Math.PI / 2, 1.2, Math.min(6, h - 5), 0.35, pick([0xe63946, 0xffd166, 0xc9473a, 0x2f9a78, 0xf4a261], u4)); }
      } else if (style === 'warehouse' && fw > 8) {
        add('cornice', front.x, top - 0.2, front.z, front.ry, fw + 0.4, 0.8, 0.5, pick([0xe8dcc8, 0x8a4a3a, 0xfff8ee], u2));
      }
      if (shopfront) add('awning', front.x, gc + 3.5, front.z, front.ry, fw * 0.92, 1, 1.6, pick(AWN, u4));
    }
    built++;
  }

  // --- assemble --------------------------------------------------------------------------------------
  const mk = (g: THREE.BufferGeometry, m: THREE.Material) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.userData.noOutline = true; return x; };
  for (const k of kinds) {
    if (!accs[k].count) continue;
    const mat = paintedMaterial(texs[k]);
    group.add(mk(accs[k].geometry(), mat));
    night.push({ mat, max: k === 'curtain' ? 1.0 : 0.9 });
  }
  const roofMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap(), side: THREE.DoubleSide });
  group.add(mk(roofs.geometry(), roofMat));
  const G = detailGeos();
  const detailMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap() });
  let detailTris = 0;
  for (const [k, list] of Object.entries(D) as [DetailKind, Inst[]][]) {
    if (!list.length) continue;
    const m = instanced(G[k], k === 'bay' ? paintedMaterial(texs.victorian) : detailMat, list);
    if (k === 'bay') night.push({ mat: m.material, max: 0.9 });
    m.userData.noOutline = true;
    group.add(m);
    detailTris += list.length * G[k].attributes.position.count / 3;
  }
  let tris = roofs.count / 3; for (const k of kinds) tris += accs[k].count / 3;
  return { built, tris: Math.round(tris + detailTris), details: Object.fromEntries(Object.entries(D).map(([k, v]) => [k, v.length])) };
}
