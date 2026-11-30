// The corner office itself, in Agent Office's idiom: chunky rounded furniture in pastels, a planked
// walnut floor, sage wainscot, rugs, pendant lamps, plants in terracotta pots. Glass runs along the
// front (north-west, toward the Golden Gate) and the front half of the left wall.
// Everything static goes into two merged vertex-colored meshes (statics, glossies); only the
// things that glow or move are meshes of their own.

import * as THREE from 'three';
import { rb, rbc, type Rng, type Updater } from './kit';
import type { Pet, Quality } from '../../../shared/types';
import { buildBonsai } from '../props/bonsai';
import { buildCat } from '../props/cat';
import { buildCorgi } from '../props/corgi';
import { box, canvasTexture, cyl, merged, place, rng, tint } from '../util';

export const RW = 6, RZ0 = -4.2, RZ1 = 4.2, RH = 3.3; // room: x in [-RW, RW], z in [RZ0, RZ1], ceiling RH
export const GLASS_Z1 = 0.6; // the left wall is glass from RZ0 up to here
// open plan: where the back wall stops, and the partition left of the right wall (behind the bookshelf)
const BACK_X1 = 4.6, BACK_SOLID = 0.8, PART_Z0 = 0.6, PART_Z1 = 3.8;
// framed art: pulled forward in the depth buffer so it never shimmers against its frame from afar
const ART = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 } as const;

const INK = 0x2b2d42;
const C = {
  wall: 0xfbf1e4, wainscot: 0x9cc5ae, trim: 0xfff6ea, base: 0x8b5e3c,
  wood: 0xc98b5a, woodDark: 0x8a5a3b, frame: 0x3d405b,
  sofa: 0x5b8def, chair: 0xff8a5b, reading: 0xf4a261,
  pot: 0xe76f51, potAlt: 0xf2e8dc, potBlue: 0x8ecae6, soil: 0x6b4226,
  leaf: 0x5fb760, leafDark: 0x3f8f45,
  covers: [0xe63946, 0x457b9d, 0xf4a261, 0x2a9d8f, 0xe9c46a, 0xf3ead8, 0xb388eb, 0x5b8def, 0xff8a5b],
};

// local offset (dx, dz) turned by ry around (x, z)
const rot = (x: number, z: number, ry: number, dx: number, dz: number): [number, number] => [x + dx * Math.cos(ry) + dz * Math.sin(ry), z - dx * Math.sin(ry) + dz * Math.cos(ry)];

// --- textures -------------------------------------------------------------------------
function plankTex() {
  return canvasTexture(512, 512, (g) => {
    const r = rng(31);
    const floor = ['#c48a5c', '#b97f52', '#cc9466'];
    g.fillStyle = '#9a6640'; g.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row++) {
      const offset = (row % 2) * 128 + r.int(0, 40);
      for (let col = -1; col < 3; col++) {
        const x = col * 256 + offset;
        g.fillStyle = floor[(row + col + 3) % 3]; g.fillRect(x + 2, row * 64 + 2, 252, 60);
        g.fillStyle = 'rgba(255,240,220,0.10)'; g.fillRect(x + 2, row * 64 + 2, 252, 8);
        g.fillStyle = 'rgba(90,50,20,0.10)';
        for (let k = 0; k < 2; k++) g.fillRect(x + 20 + r() * 200, row * 64 + 18 + k * 18, 40 + r() * 60, 2);
      }
      g.fillStyle = '#8f5e3c'; g.fillRect(0, row * 64, 512, 3);
    }
  }, { repeat: [6, 4.2] });
}

function rugTex() {
  // round rug under the cooler: cream with terracotta and sage rings, a scatter of dots
  return canvasTexture(512, 512, (g, w) => {
    const c = w / 2;
    const ring = (rad: number, width: number, col: string) => { g.strokeStyle = col; g.lineWidth = width; g.beginPath(); g.arc(c, c, rad, 0, 7); g.stroke(); };
    g.fillStyle = '#f6ead6'; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill();
    ring(c - 16, 26, '#e8a87c'); ring(c - 40, 6, '#fff6ea'); ring(c - 58, 10, '#7fb59a');
    g.fillStyle = '#e8a87c';
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; g.beginPath(); g.arc(c + Math.cos(a) * 150, c + Math.sin(a) * 150, 10, 0, 7); g.fill(); }
    g.fillStyle = '#f1dcc0'; g.beginPath(); g.arc(c, c, 110, 0, 7); g.fill();
  });
}

function stripeRugTex(base: string, stripe: string, edge: string) {
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = edge; g.beginPath(); g.roundRect(0, 0, w, h, 70); g.fill();
    g.fillStyle = base; g.beginPath(); g.roundRect(26, 26, w - 52, h - 52, 52); g.fill();
    g.fillStyle = stripe;
    for (let y = 70; y < h - 70; y += 64) g.fillRect(60, y, w - 120, 18);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let y = 102; y < h - 70; y += 64) for (let x = 80; x < w - 80; x += 36) g.fillRect(x, y, 10, 10);
  });
}

function slatTex() {
  return canvasTexture(256, 64, (g, w, h) => {
    g.fillStyle = '#6b4a32'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { g.fillStyle = x % 32 ? '#c99566' : '#d3a273'; g.fillRect(x + 2, 0, 12, h); }
  }, { repeat: [RW * 2 / 1.2, (RZ1 - RZ0) / 0.3] });
}

function neonTex(text: string) {
  return canvasTexture(512, 128, (g, w) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, 128);
    g.font = 'italic 600 72px "Brush Script MT", "Snell Roundhand", cursive'; g.textAlign = 'center';
    g.shadowColor = '#ff7ab0'; g.shadowBlur = 24; g.fillStyle = '#ffd0e4'; g.fillText(text, w / 2, 88); g.fillText(text, w / 2, 88);
  });
}

function menuTex() {
  return canvasTexture(256, 200, (g, w, h) => {
    g.fillStyle = '#33433f'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.05)'; for (let i = 0; i < 40; i++) g.fillRect(Math.random() * w, Math.random() * h, 30, 2);
    g.fillStyle = '#fff6ea'; g.textAlign = 'center';
    g.font = 'bold 30px "Chalkboard SE", "Comic Sans MS", cursive'; g.fillText('Coffee Bar', w / 2, 40);
    g.font = '20px "Chalkboard SE", "Comic Sans MS", cursive'; g.textAlign = 'left';
    const rows = [['oat latte', '5'], ['cortado', '4'], ['cold brew', '5'], ['kombucha', 'tap']];
    rows.forEach(([a, b], i) => { g.fillStyle = '#fff6ea'; g.fillText(a, 26, 82 + i * 28); g.fillStyle = '#ffd166'; g.fillText(b, 196, 82 + i * 28); });
    g.strokeStyle = '#ff8a5b'; g.lineWidth = 3; g.beginPath(); g.moveTo(60, 52); g.lineTo(196, 52); g.stroke();
  });
}

// A cozy flat illustration of the Golden Gate at sunset, for the poster over the credenza.
function posterTex() {
  return canvasTexture(256, 340, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h * 0.62);
    sky.addColorStop(0, '#5b6fb5'); sky.addColorStop(0.55, '#f6a57c'); sky.addColorStop(1, '#ffd89a');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff1c4'; g.beginPath(); g.arc(w * 0.68, h * 0.46, 30, 0, 7); g.fill();
    g.fillStyle = '#8a6a8a'; g.beginPath(); g.moveTo(0, h * 0.6); g.quadraticCurveTo(w * 0.3, h * 0.42, w * 0.55, h * 0.58); g.lineTo(w, h * 0.56); g.lineTo(w, h * 0.64); g.lineTo(0, h * 0.64); g.fill();
    g.fillStyle = '#3f6a9a'; g.fillRect(0, h * 0.62, w, h * 0.38);
    g.fillStyle = 'rgba(255,220,170,0.6)'; for (let i = 0; i < 6; i++) g.fillRect(w * 0.52 + i * 5 - 20, h * 0.66 + i * 12, 40 - i * 4, 3);
    g.fillStyle = '#d8442e';
    for (const x of [w * 0.22, w * 0.78]) { g.fillRect(x - 6, h * 0.2, 12, h * 0.5); g.fillRect(x - 10, h * 0.28, 20, 5); g.fillRect(x - 10, h * 0.38, 20, 5); }
    g.fillRect(0, h * 0.585, w, 8);
    g.strokeStyle = '#d8442e'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, h * 0.42); g.quadraticCurveTo(w * 0.11, h * 0.36, w * 0.22, h * 0.2); g.quadraticCurveTo(w * 0.5, h * 0.66, w * 0.78, h * 0.2); g.quadraticCurveTo(w * 0.89, h * 0.36, w, h * 0.42); g.stroke();
    g.lineWidth = 1.2; for (let x = w * 0.26; x < w * 0.75; x += 9) { const t = (x - w * 0.22) / (w * 0.56); const y = h * 0.2 + (1 - (2 * t - 1) ** 2) * h * 0.23; g.beginPath(); g.moveTo(x, y); g.lineTo(x, h * 0.585); g.stroke(); }
    g.fillStyle = '#fff6ea'; g.fillRect(0, h * 0.86, w, h * 0.14);
    g.fillStyle = '#2b2d42'; g.font = 'bold 26px "Avenir Next", "Helvetica Neue", sans-serif'; g.textAlign = 'center'; g.fillText('SAN FRANCISCO', w / 2, h * 0.95);
  });
}

function printTex(kind: number) {
  return canvasTexture(128, 160, (g, w, h) => {
    if (kind === 0) {
      g.fillStyle = '#ffefe6'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffb48c'; g.beginPath(); g.arc(w / 2, h * 0.45, 34, 0, 7); g.fill();
      g.fillStyle = '#7fb59a'; g.beginPath(); g.moveTo(0, h * 0.75); g.quadraticCurveTo(w * 0.4, h * 0.45, w, h * 0.7); g.lineTo(w, h); g.lineTo(0, h); g.fill();
      g.fillStyle = '#4f8f75'; g.beginPath(); g.moveTo(0, h * 0.9); g.quadraticCurveTo(w * 0.6, h * 0.62, w, h * 0.85); g.lineTo(w, h); g.lineTo(0, h); g.fill();
    } else if (kind === 1) {
      g.fillStyle = '#e7f0ff'; g.fillRect(0, 0, w, h);
      const cols = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2'];
      for (let i = 0; i < 4; i++) { g.fillStyle = cols[i]; g.beginPath(); g.arc(30 + (i % 2) * 68, 40 + Math.floor(i / 2) * 76, 24, 0, 7); g.fill(); }
    } else {
      g.fillStyle = '#fffbe0'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#2b2d42'; g.lineWidth = 4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(w / 2, h * 0.85); g.bezierCurveTo(w * 0.4, h * 0.6, w * 0.6, h * 0.45, w / 2, h * 0.2); g.stroke();
      g.fillStyle = '#5fb760';
      for (let i = 0; i < 6; i++) { const y = h * 0.3 + i * 15; g.beginPath(); g.ellipse(w / 2 + (i % 2 ? 16 : -16), y, 15, 7, i % 2 ? -0.5 : 0.5, 0, 7); g.fill(); }
    }
  });
}

// --- props --------------------------------------------------------------------------------
// A potted plant, its pot on the floor (or a surface at y) at x, z.
function plant(out: THREE.BufferGeometry[], r: Rng, kind: 'monstera' | 'fig' | 'snake' | 'succulent' | 'trailing', x: number, z: number, s = 1, y = 0, potColor = C.pot) {
  const potH = (kind === 'succulent' ? 0.12 : 0.46) * s, potR = (kind === 'succulent' ? 0.07 : 0.26) * s;
  out.push(place(tint(new THREE.CylinderGeometry(potR, potR * 0.78, potH, 18), potColor), x, y + potH / 2, z));
  out.push(place(tint(new THREE.TorusGeometry(potR * 0.97, potR * 0.1, 6, 18), new THREE.Color(potColor).offsetHSL(0, 0, -0.06).getHex()), x, y + potH, z, Math.PI / 2));
  out.push(cyl(potR * 0.92, potR * 0.92, 0.01, C.soil, x, y + potH - 0.03 * s, z, 14));
  const top = y + potH - 0.02 * s;
  const green = () => new THREE.Color(r() < 0.5 ? C.leaf : C.leafDark).offsetHSL(r.range(-0.02, 0.02), 0, r.range(-0.04, 0.04)).getHex();
  if (kind === 'monstera') {
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * Math.PI * 2 + r() * 0.4, lean = r.range(0.35, 0.9), len = r.range(0.55, 0.95) * s;
      const tx = x + Math.cos(a) * Math.sin(lean) * len, tz = z + Math.sin(a) * Math.sin(lean) * len, ty = top + Math.cos(lean) * len;
      const stem = new THREE.CylinderGeometry(0.008 * s, 0.012 * s, len, 5); stem.translate(0, len / 2, 0);
      out.push(place(tint(stem, 0x4f8f45), x, top, z, Math.sin(a) * lean, 0, -Math.cos(a) * lean));
      out.push(place(tint(new THREE.SphereGeometry(0.2 * s, 10, 6), green()), tx, ty, tz, Math.sin(a) * (lean + 0.5), -a, -Math.cos(a) * (lean + 0.5) * 0, 1.0, 0.14, 1.25));
    }
  } else if (kind === 'fig') {
    const H = 1.35 * s;
    out.push(place(tint(new THREE.CylinderGeometry(0.02 * s, 0.035 * s, H, 6), C.woodDark), x, top + H / 2, z, 0, 0, 0.04));
    for (let k = 0; k < 44; k++) {
      const yy = top + H * r.range(0.3, 1.05), a = r() * Math.PI * 2, rad = r.range(0.06, 0.32) * s * (1.15 - (yy - top) / H * 0.5);
      out.push(place(tint(new THREE.SphereGeometry(0.12 * s, 8, 6), green()), x + Math.cos(a) * rad, yy, z + Math.sin(a) * rad, r.range(-0.8, 0.8), a, r.range(-0.6, 0.6), 1.2, 0.3, 1.5));
    }
  } else if (kind === 'snake') {
    for (let k = 0; k < 9; k++) {
      const a = r() * Math.PI * 2, d = r() * 0.12 * s, h = r.range(0.55, 1.0) * s;
      const blade = new THREE.ConeGeometry(0.055 * s, h, 4); blade.translate(0, h / 2, 0); blade.scale(1, 1, 0.35);
      out.push(place(tint(blade, k % 3 ? C.leafDark : 0x7bbf5e), x + Math.cos(a) * d, top, z + Math.sin(a) * d, r.range(-0.15, 0.15), a, r.range(-0.15, 0.15)));
    }
  } else if (kind === 'succulent') {
    for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2; out.push(place(tint(new THREE.SphereGeometry(0.03 * s, 6, 4), k % 2 ? 0x7fc8a0 : 0x5fb790), x + Math.cos(a) * 0.035 * s, top + 0.03 * s, z + Math.sin(a) * 0.035 * s, 0, a, 0.6, 1, 0.6, 1.6)); }
    out.push(place(tint(new THREE.SphereGeometry(0.03 * s, 6, 4), 0x9ad8b0), x, top + 0.05 * s, z));
  } else if (kind === 'trailing') {
    for (let k = 0; k < 14; k++) {
      const a = r() * Math.PI * 2, d = potR * r.range(0.6, 1.1), drop = r.range(0, 0.35) * s;
      out.push(place(tint(new THREE.SphereGeometry(0.035 * s, 6, 4), green()), x + Math.cos(a) * d, top - drop + 0.03, z + Math.sin(a) * d, 0, a, 0, 1.3, 0.5, 1));
    }
  }
}

// A cone-shaded pendant lamp hanging from the ceiling to shade height y.
function pendant(out: THREE.BufferGeometry[], glows: THREE.BufferGeometry[], x: number, y: number, z: number, color: number, s = 1) {
  out.push(cyl(0.006, 0.006, RH - y, INK, x, y, z, 4));
  const shade = new THREE.ConeGeometry(0.26 * s, 0.24 * s, 20, 1, true); out.push(place(tint(shade, color), x, y, z));
  out.push(cyl(0.04 * s, 0.05 * s, 0.05 * s, INK, x, y + 0.1 * s, z, 10));
  glows.push(place(new THREE.SphereGeometry(0.075 * s, 12, 8), x, y - 0.11 * s, z));
}

function armchair(out: THREE.BufferGeometry[], x: number, z: number, ry: number, color: number, s = 1) {
  const p = (dx: number, dz: number) => rot(x, z, ry, dx * s, dz * s);
  const dark = new THREE.Color(color).offsetHSL(0, 0, -0.08).getHex();
  let [px, pz] = p(0, 0); out.push(rb(0.86 * s, 0.32 * s, 0.82 * s, 0.1 * s, color, px, 0.1 * s, pz, ry));
  [px, pz] = p(0, 0.04); out.push(rb(0.62 * s, 0.14 * s, 0.66 * s, 0.07 * s, new THREE.Color(color).offsetHSL(0, 0, 0.05).getHex(), px, 0.4 * s, pz, ry));
  [px, pz] = p(0, -0.34); out.push(rb(0.86 * s, 0.5 * s, 0.2 * s, 0.09 * s, dark, px, 0.38 * s, pz, ry));
  for (const sx of [-1, 1]) { [px, pz] = p(sx * 0.37, 0.02); out.push(rb(0.16 * s, 0.32 * s, 0.82 * s, 0.07 * s, dark, px, 0.38 * s, pz, ry)); }
  for (const [dx, dz] of [[-0.32, -0.3], [0.32, -0.3], [-0.32, 0.3], [0.32, 0.3]]) { [px, pz] = p(dx, dz); out.push(cyl(0.025 * s, 0.018 * s, 0.1 * s, C.woodDark, px, 0, pz, 6)); }
}

function book(out: THREE.BufferGeometry[], x: number, y: number, z: number, ry: number, h: number, t: number, d: number, color: number) {
  out.push(rb(t, h, d, 0.008, color, x, y, z, ry));
  out.push(box(t * 0.92, 0.006, d * 0.7, 0xfff6ea, x, y + h * 0.75, z, ry));
}

// --- the room -------------------------------------------------------------------------------
export function buildInterior(group: THREE.Group, statics: THREE.BufferGeometry[], glossies: THREE.BufferGeometry[], updaters: Updater[], r: Rng, { quality = 'high', openPlan = false }: { quality?: Quality; openPlan?: boolean } = {}) {
  let bonsai: ReturnType<typeof buildBonsai> | null = null;
  const S = statics, G = glossies;
  const glows: THREE.BufferGeometry[] = [];

  // floor, rug, ceiling
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(RW * 2, RZ1 - RZ0), new THREE.MeshStandardMaterial({ map: plankTex(), roughness: 0.6 }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = (RZ0 + RZ1) / 2; floor.receiveShadow = true; group.add(floor);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.95, 64), new THREE.MeshStandardMaterial({ map: rugTex(), roughness: 1 }));
  rug.rotation.x = -Math.PI / 2; rug.position.y = 0.006; rug.receiveShadow = true; group.add(rug);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(RW * 2, RZ1 - RZ0), new THREE.MeshStandardMaterial({ map: slatTex(), roughness: 0.7 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, RH, (RZ0 + RZ1) / 2); group.add(ceil);
  // a soffit band round the ceiling edge, the window head
  S.push(box(RW * 2, 0.22, 0.3, C.trim, 0, RH - 0.22, RZ0 + 0.15), box(0.3, 0.22, RZ1 - RZ0, C.trim, -RW + 0.15, RH - 0.22, 0));
  if (openPlan) S.push(box(BACK_X1 + RW, 0.22, 0.3, C.trim, (BACK_X1 - RW) / 2, RH - 0.22, RZ1 - 0.15));
  else S.push(box(RW * 2, 0.22, 0.3, C.trim, 0, RH - 0.22, RZ1 - 0.15), box(0.3, 0.22, RZ1 - RZ0, C.trim, RW - 0.15, RH - 0.22, 0));

  // walls: cream above a sage wainscot with a cream rail and a walnut skirting
  const wall = (len: number, cx: number, cz: number, ry: number) => {
    const g = new THREE.PlaneGeometry(len, RH); place(g, cx, RH / 2, cz, 0, ry);
    S.push(tint(g, C.wall));
    const w = new THREE.PlaneGeometry(len, 1.0); place(w, cx + Math.sin(ry) * 0.012, 0.5, cz + Math.cos(ry) * 0.012, 0, ry); S.push(tint(w, C.wainscot));
    // panels
    const n = Math.round(len / 0.9);
    for (let i = 0; i < n; i++) {
      const u = -len / 2 + (i + 0.5) * len / n;
      S.push(rbc(len / n - 0.16, 0.6, 0.03, 0.02, 0x8fbaa2, cx + Math.cos(ry) * u + Math.sin(ry) * 0.02, 0.52, cz - Math.sin(ry) * u + Math.cos(ry) * 0.02, 0, ry));
    }
    S.push(rbc(len, 0.05, 0.05, 0.02, C.trim, cx + Math.sin(ry) * 0.02, 1.0, cz + Math.cos(ry) * 0.02, 0, ry));
    S.push(rbc(len, 0.12, 0.04, 0.015, C.base, cx + Math.sin(ry) * 0.02, 0.06, cz + Math.cos(ry) * 0.02, 0, ry));
  };
  if (openPlan) {
    // the lounge opens onto the floor: the back wall stops short of the corner (a way through by the
    // credenza), and the right wall is just a partition behind the bookshelf, sofa-backed to the office
    wall(BACK_SOLID + RW, (BACK_SOLID - RW) / 2, RZ1, Math.PI);
    S.push(box(BACK_SOLID + RW, RH, 0.14, 0xf1e6d2, (BACK_SOLID - RW) / 2, 0, RZ1 + 0.08));
    // past the bar the wall turns to glass over a low sage band, with a panel for the poster and prints
    const gx0 = BACK_SOLID, gx1 = BACK_X1, gw = gx1 - gx0;
    S.push(box(gw, 1.0, 0.16, C.wainscot, (gx0 + gx1) / 2, 0, RZ1 + 0.02), box(gw, 0.05, 0.22, C.trim, (gx0 + gx1) / 2, 1.0, RZ1 + 0.02));
    S.push(box(2.25, 1.62, 0.12, C.wall, 3.35, 1.0, RZ1 + 0.07), box(2.3, 0.05, 0.2, C.trim, 3.35, 2.62, RZ1 + 0.04));
    const gp = new THREE.Mesh(new THREE.PlaneGeometry(gw, RH), new THREE.MeshPhysicalMaterial({ color: 0xd6f1ff, transparent: true, opacity: 0.1, roughness: 0.02, depthWrite: false })); gp.position.set((gx0 + gx1) / 2, RH / 2, RZ1 + 0.02); group.add(gp);
    for (const x of [gx0, 2.2, gx1]) G.push(rb(0.07, RH, 0.09, 0.02, INK, x, 0, RZ1 + 0.02));
    G.push(box(gw, 0.08, 0.1, INK, (gx0 + gx1) / 2, RH - 0.3, RZ1 + 0.02));
    S.push(box(0.2, RH, 0.2, C.trim, BACK_X1, 0, RZ1 + 0.02));
    wall(PART_Z1 - PART_Z0, RW, (PART_Z0 + PART_Z1) / 2, -Math.PI / 2);
    S.push(box(0.14, RH, PART_Z1 - PART_Z0, 0xf1e6d2, RW + 0.08, 0, (PART_Z0 + PART_Z1) / 2));
    for (const z of [PART_Z0, PART_Z1]) S.push(box(0.2, RH, 0.2, C.trim, RW + 0.02, 0, z));
    S.push(box(0.3, 0.22, PART_Z1 - PART_Z0, C.trim, RW - 0.15, RH - 0.22, (PART_Z0 + PART_Z1) / 2));
  } else {
    wall(RW * 2, 0, RZ1, Math.PI);
    wall(RZ1 - RZ0, RW, 0, -Math.PI / 2);
  }
  wall(RZ1 - GLASS_Z1, -RW, (GLASS_Z1 + RZ1) / 2, Math.PI / 2);

  // glass, with ink mullions and a low sill
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xd6f1ff, transparent: true, opacity: 0.08, roughness: 0.02, metalness: 0, depthWrite: false });
  const g1 = new THREE.Mesh(new THREE.PlaneGeometry(RW * 2, RH), glassMat); g1.position.set(0, RH / 2, RZ0); group.add(g1);
  const g2 = new THREE.Mesh(new THREE.PlaneGeometry(GLASS_Z1 - RZ0, RH), glassMat); g2.position.set(-RW, RH / 2, (RZ0 + GLASS_Z1) / 2); g2.rotation.y = Math.PI / 2; group.add(g2);
  // glints: a couple of slanted white streaks per pane, the cartoon cue for glass
  const glint = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false });
  const glints: THREE.BufferGeometry[] = [];
  for (let x = -RW + 0.75; x < RW; x += 3.0) for (const [dx, w] of [[-0.2, 0.16], [0.08, 0.06]]) glints.push(place(new THREE.PlaneGeometry(w, 1.5), x + dx, 1.9, RZ0 + 0.01, 0, 0, -0.45));
  for (let z = RZ0 + 0.6; z < GLASS_Z1 - 0.3; z += 2.4) for (const [dz, w] of [[-0.2, 0.16], [0.08, 0.06]]) glints.push(place(new THREE.PlaneGeometry(w, 1.5), -RW + 0.01, 1.9, z + dz, 0, Math.PI / 2, -0.45));
  const glintMesh = new THREE.Mesh(mergeSimple(glints), glint); glintMesh.userData.noOutline = true; group.add(glintMesh);
  for (let x = -RW; x <= RW + 0.01; x += 1.5) G.push(rb(0.07, RH, 0.09, 0.02, INK, x, 0, RZ0));
  for (let z = RZ0 + 1.2; z <= GLASS_Z1 + 0.01; z += 1.2) G.push(rb(0.09, RH, 0.07, 0.02, INK, -RW, 0, z));
  G.push(rb(RW * 2, 0.1, 0.16, 0.03, INK, 0, 0, RZ0), rb(0.16, 0.1, GLASS_Z1 - RZ0, 0.03, INK, -RW, 0, (RZ0 + GLASS_Z1) / 2));
  G.push(box(RW * 2, 0.08, 0.1, INK, 0, RH - 0.3, RZ0 + 0.02), box(0.1, 0.08, GLASS_Z1 - RZ0, INK, -RW + 0.02, RH - 0.3, (RZ0 + GLASS_Z1) / 2));

  // pendant lamps: a trio over the cooler, two over the bar, one over the lounge table
  pendant(S, glows, -0.85, 2.62, -0.7, 0xffd166);
  pendant(S, glows, 0.0, 2.5, -1.15, 0xff8a5b);
  pendant(S, glows, 0.85, 2.66, -0.6, 0x8fd3d0);
  pendant(S, glows, -2.05, 2.25, 3.55, 0xffd166, 0.8);
  pendant(S, glows, -0.45, 2.25, 3.55, 0xffd166, 0.8);
  pendant(S, glows, 3.9, 2.3, -2.1, 0xffd166, 1.15);

  // --- lounge (front right): a big blue sofa against the right wall, a coffee table, an armchair, a pouf
  const lounge = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 2.9), new THREE.MeshStandardMaterial({ map: stripeRugTex('#bde0fe', '#8ecae6', '#fff6ea'), transparent: true, alphaTest: 0.5, roughness: 1 }));
  lounge.rotation.x = -Math.PI / 2; lounge.rotation.z = Math.PI / 2; lounge.position.set(4.15, 0.007, -2.1); lounge.receiveShadow = true; group.add(lounge);
  {
    const x = 5.3, z = -2.1, L = 2.5;
    S.push(rb(0.95, 0.3, L, 0.1, C.sofa, x, 0.08, z));
    for (const dz of [-0.6, 0.6]) S.push(rb(0.76, 0.17, 1.16, 0.08, 0x77a3f5, x - 0.08, 0.36, z + dz));
    S.push(rb(0.26, 0.62, L, 0.12, 0x4f7fdf, x + 0.36, 0.34, z));
    for (const dz of [-0.6, 0.6]) S.push(rbc(0.18, 0.42, 1.12, 0.09, 0x77a3f5, x + 0.2, 0.72, z + dz, 0, 0, 0.2));
    for (const s of [-1, 1]) S.push(rb(0.95, 0.52, 0.24, 0.1, 0x4f7fdf, x, 0.08, z + s * (L / 2 + 0.1)));
    for (const [dx, dz] of [[-0.4, -1.3], [0.4, -1.3], [-0.4, 1.3], [0.4, 1.3]]) S.push(cyl(0.035, 0.025, 0.08, C.woodDark, x + dx, 0, z + dz, 8));
    S.push(rbc(0.14, 0.36, 0.36, 0.1, 0xffd166, x + 0.08, 0.66, z - 0.75, 0, 0.2, 0.25), rbc(0.14, 0.34, 0.34, 0.1, 0xef476f, x + 0.08, 0.65, z + 0.8, 0, -0.25, 0.25));
    // a throw over one arm
    S.push(rbc(0.5, 0.05, 0.3, 0.02, 0xffd6a5, x - 0.05, 0.62, z + 1.33, 0, 0, 0.1));
  }
  {
    // round coffee table with a pedestal; books, the bonsai, a mug
    const x = 3.9, z = -2.1;
    S.push(cyl(0.5, 0.5, 0.06, C.wood, x, 0.38, z, 32), cyl(0.06, 0.09, 0.38, C.frame, x, 0, z, 12), cyl(0.28, 0.3, 0.03, C.frame, x, 0, z, 20));
    for (let i = 0; i < 3; i++) S.push(rb(0.3, 0.04, 0.22, 0.01, r.pick(C.covers), x - 0.2, 0.44 + i * 0.04, z - 0.12, r() * 0.4));
    bonsai = buildBonsai(x + 0.15, 0.41, z + 0.12);
    group.add(bonsai);
    S.push(cyl(0.04, 0.035, 0.09, 0xfff6ea, x + 0.2, 0.44, z - 0.22, 12), cyl(0.034, 0.034, 0.005, 0x7a4a2a, x + 0.2, 0.525, z - 0.22, 12));
  }
  armchair(S, 2.75, -2.95, 2.3, C.chair);
  S.push(place(tint(new THREE.SphereGeometry(0.36, 20, 12), 0xffd6a5), 2.85, 0.19, -1.05, 0, 0, 0, 1, 0.55, 1));
  S.push(place(tint(new THREE.TorusGeometry(0.3, 0.035, 6, 20), 0xf4c58e), 2.85, 0.37, -1.05, Math.PI / 2));
  // floor lamp by the sofa's far end
  {
    const x = 5.45, z = -0.45;
    S.push(cyl(0.18, 0.2, 0.04, INK, x, 0, z, 18), cyl(0.015, 0.015, 1.45, INK, x, 0.04, z, 6));
    const sh = new THREE.CylinderGeometry(0.16, 0.24, 0.3, 20, 1, true); place(sh, x, 1.55, z); S.push(tint(sh, 0xfff1c4));
    glows.push(place(new THREE.SphereGeometry(0.07, 10, 8), x, 1.47, z));
  }
  plant(S, r, 'monstera', 5.4, -3.7, 1.05);

  // --- right wall: a chunky bookshelf with books, pots and a globe, the neon over it
  {
    const x = RW - 0.24, z0 = 0.85, z1 = 3.55, H = 2.05, D = 0.42;
    S.push(rb(D, 0.06, z1 - z0, 0.02, C.wood, x, 0, (z0 + z1) / 2), rb(D, 0.07, z1 - z0 + 0.04, 0.02, C.wood, x, H - 0.07, (z0 + z1) / 2));
    for (const zz of [z0, (z0 + z1) / 2, z1]) S.push(rb(D, H, 0.06, 0.02, C.wood, x, 0, zz));
    S.push(box(0.02, H, z1 - z0, 0xf6e3c8, RW - 0.03, 0, (z0 + z1) / 2));
    const shelves = [0.06, 0.55, 1.03, 1.51];
    for (const y of shelves.slice(1)) S.push(rb(D, 0.05, z1 - z0, 0.015, C.wood, x, y - 0.05, (z0 + z1) / 2));
    shelves.forEach((y, si) => {
      for (let [a, b] of [[z0 + 0.06, (z0 + z1) / 2 - 0.03], [(z0 + z1) / 2 + 0.03, z1 - 0.03]]) {
        let zz = a + 0.02;
        const mode = (si * 2 + (a > z0 + 0.1 ? 1 : 0)) % 4;
        if (mode === 3) {
          // a plant and a little stack
          plant(S, r, si % 2 ? 'trailing' : 'succulent', x, a + 0.3, si % 2 ? 0.55 : 1.4, y, si % 2 ? C.potAlt : C.potBlue);
          for (let k = 0; k < 3; k++) S.push(rb(0.28, 0.05, 0.2, 0.01, r.pick(C.covers), x, y + k * 0.05, b - 0.22, r() * 0.2));
          continue;
        }
        if (mode === 1 && si === 2) {
          // a globe
          S.push(cyl(0.06, 0.07, 0.02, C.frame, x, y, b - 0.25, 12));
          S.push(place(tint(new THREE.SphereGeometry(0.13, 16, 12), 0x8ecae6), x, y + 0.17, b - 0.25));
          S.push(place(tint(new THREE.TorusGeometry(0.15, 0.008, 4, 24, Math.PI), 0xe9c46a), x, y + 0.17, b - 0.25, 0, Math.PI / 2, 0.4));
          b -= 0.45;
        }
        while (zz < b - 0.05) {
          const t = r.range(0.04, 0.07), h = r.range(0.24, 0.36);
          if (r() < 0.1 && zz < b - 0.3) { // a leaning one
            S.push(rbc(0.24, h, t, 0.008, r.pick(C.covers), x, y + h * 0.45 + 0.01, zz + 0.1, 0.45, 0, 0)); zz += 0.22; continue;
          }
          book(S, x, y, zz + t / 2, 0, h, t, 0.25, r.pick(C.covers));
          zz += t + 0.004;
        }
      }
    });
    // plant on top
    plant(S, r, 'trailing', x, 1.3, 0.7, H, C.pot);
  }
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshBasicMaterial({ map: neonTex('stay curious'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  neon.position.set(RW - 0.07, 2.62, 2.45);
  S.push(rb(0.05, 0.56, 1.75, 0.06, 0x3d405b, RW - 0.035, 2.34, 2.45)); neon.rotation.y = -Math.PI / 2; group.add(neon);
  // a fig in the back corner, unless that corner is the way out to the open floor
  if (!openPlan) plant(S, r, 'fig', 5.35, 3.75, 1.1);

  // --- back wall: the espresso bar (kombucha on tap), open shelves, a chalkboard menu
  {
    const z = RZ1 - 0.33, x0 = -2.8, x1 = 0.4, cx = (x0 + x1) / 2, L = x1 - x0;
    S.push(box(L - 0.06, 0.1, 0.56, INK, cx, 0, z + 0.03));
    S.push(rb(L, 0.82, 0.62, 0.04, 0x9cc5ae, cx, 0.08, z));
    for (let i = 0; i < 4; i++) {
      const dx = x0 + (i + 0.5) * L / 4;
      S.push(rb(L / 4 - 0.1, 0.66, 0.03, 0.02, 0xb4d6c2, dx, 0.16, z - 0.31));
      S.push(rb(0.14, 0.025, 0.03, 0.01, 0xe9c46a, dx, 0.74, z - 0.34));
    }
    S.push(rb(L + 0.1, 0.06, 0.7, 0.02, 0xe0b487, cx, 0.9, z - 0.02));
    // espresso machine: a rounded mint body, chrome top, group head, portafilter, drip tray
    const ex = -2.15, ey = 0.96;
    G.push(rb(0.58, 0.4, 0.42, 0.07, 0x8fd3d0, ex, ey, z + 0.02));
    G.push(rb(0.6, 0.05, 0.44, 0.02, 0xdfe6ea, ex, ey + 0.4, z + 0.02));
    G.push(cyl(0.05, 0.05, 0.08, 0xc8ccd0, ex - 0.1, ey + 0.17, z - 0.22, 10), cyl(0.05, 0.05, 0.08, 0xc8ccd0, ex + 0.12, ey + 0.17, z - 0.22, 10));
    G.push(place(tint(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 6), INK), ex - 0.1, ey + 0.17, z - 0.32, Math.PI / 2, 0, 0));
    G.push(rb(0.5, 0.03, 0.16, 0.01, 0x9aa0a6, ex, ey, z - 0.24));
    for (const dx of [-0.1, 0.12]) S.push(cyl(0.035, 0.03, 0.07, 0xfff6ea, ex + dx, ey + 0.03, z - 0.24, 10));
    G.push(place(tint(new THREE.SphereGeometry(0.035, 10, 8), 0xffffff), ex + 0.18, ey + 0.32, z - 0.19, 0, 0, 0, 1, 1, 0.4));
    // grinder
    S.push(rb(0.16, 0.24, 0.18, 0.04, INK, ex + 0.46, ey, z));
    G.push(place(tint(new THREE.CylinderGeometry(0.08, 0.04, 0.18, 12), 0xd9a066), ex + 0.46, ey + 0.33, z));
    // kombucha taps on a wooden board
    S.push(rb(0.7, 0.4, 0.04, 0.03, C.wood, -0.9, 1.05, RZ1 - 0.02));
    for (let i = 0; i < 3; i++) {
      const tx = -1.1 + i * 0.2;
      G.push(place(tint(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 6), 0xc8a060), tx, 1.24, RZ1 - 0.08, Math.PI / 2));
      S.push(rb(0.03, 0.09, 0.03, 0.012, [0xef476f, 0xffd166, 0x06d6a0][i], tx, 1.27, RZ1 - 0.13));
    }
    // cups, a cake stand of croissants under a dome
    for (let i = 0; i < 5; i++) S.push(cyl(0.04, 0.035, 0.1, [0xfff6ea, 0xffd6a5, 0xbde0fe][i % 3], -1.45 + i * 0.09, 0.96, z - 0.18, 10));
    S.push(cyl(0.02, 0.03, 0.12, 0xfff6ea, 0.05, 0.96, z - 0.05, 8), cyl(0.18, 0.18, 0.02, 0xfff6ea, 0.05, 1.08, z - 0.05, 20));
    for (let i = 0; i < 4; i++) { const a = i * 1.6; S.push(place(tint(new THREE.TorusGeometry(0.045, 0.025, 6, 10, Math.PI), 0xd9a066), 0.05 + Math.cos(a) * 0.08, 1.11, z - 0.05 + Math.sin(a) * 0.08, -Math.PI / 2, 0, a)); }
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.19, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.25, depthWrite: false }));
    dome.position.set(0.05, 1.1, z - 0.05); dome.userData.noOutline = true; group.add(dome);
    S.push(place(tint(new THREE.SphereGeometry(0.018, 8, 6), INK), 0.05, 1.3, z - 0.05));
    // open shelves with mugs and jars
    for (const y of [1.62, 2.06]) {
      S.push(rb(1.3, 0.04, 0.24, 0.015, C.wood, -2.05, y, RZ1 - 0.13));
      for (const dx of [-0.55, 0.55]) S.push(rb(0.03, 0.1, 0.2, 0.01, INK, -2.05 + dx, y - 0.1, RZ1 - 0.12));
      for (let i = 0; i < 6; i++) {
        const mx = -2.6 + i * 0.21;
        if ((i + (y > 2 ? 1 : 0)) % 3 === 2) { G.push(cyl(0.05, 0.05, 0.16, 0xd8eef0, mx, y + 0.04, RZ1 - 0.13, 12)); S.push(cyl(0.052, 0.052, 0.03, C.wood, mx, y + 0.2, RZ1 - 0.13, 12)); continue; }
        const col = [0xef476f, 0xffd166, 0x8ecae6, 0xfff6ea, 0x06d6a0][(i * 3 + (y > 2 ? 2 : 0)) % 5];
        S.push(cyl(0.045, 0.04, 0.1, col, mx, y + 0.04, RZ1 - 0.13, 12));
        S.push(place(tint(new THREE.TorusGeometry(0.028, 0.009, 5, 10), col), mx + 0.05, y + 0.09, RZ1 - 0.13));
      }
    }
    // chalkboard menu
    S.push(rb(0.92, 0.72, 0.04, 0.03, C.woodDark, -0.55, 1.62, RZ1 - 0.03));
    const menu = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.6), new THREE.MeshStandardMaterial({ map: menuTex(), roughness: 1 }));
    menu.position.set(-0.55, 1.98, RZ1 - 0.06); menu.rotation.y = Math.PI; group.add(menu);
    // two stools
    for (const sx of [-2.1, -0.6]) {
      S.push(cyl(0.2, 0.2, 0.08, 0xff8a5b, sx, 0.72, z - 0.75, 18), place(tint(new THREE.TorusGeometry(0.19, 0.03, 6, 18), 0xe07a5f), sx, 0.8, z - 0.75, Math.PI / 2));
      S.push(cyl(0.025, 0.04, 0.72, INK, sx, 0, z - 0.75, 8), place(tint(new THREE.TorusGeometry(0.14, 0.012, 4, 16), INK), sx, 0.28, z - 0.75, Math.PI / 2), cyl(0.18, 0.2, 0.03, INK, sx, 0, z - 0.75, 16));
    }
    plant(S, r, 'snake', 1.0, RZ1 - 0.35, 1.0, 0, C.potBlue);
  }

  // --- back wall, right half: a credenza under a Golden Gate poster and two prints
  {
    const x = 3.2, z = RZ1 - 0.26;
    S.push(rb(2.3, 0.62, 0.46, 0.05, C.wood, x, 0.12, z));
    for (let i = 0; i < 3; i++) {
      const dx = x - 0.77 + i * 0.77;
      S.push(rb(0.7, 0.5, 0.03, 0.03, [0xffd6a5, 0xbde0fe, 0xcaffbf][i], dx, 0.18, z - 0.23));
      S.push(cyl(0.025, 0.025, 0.03, INK, dx, 0.46, z - 0.25, 8));
    }
    for (const dx of [-1.0, 1.0]) for (const dz of [-0.15, 0.15]) S.push(cyl(0.025, 0.015, 0.12, C.woodDark, x + dx, 0, z + dz, 6));
    // record player and a vase of tulips
    S.push(rb(0.42, 0.08, 0.34, 0.02, 0xfff6ea, x - 0.6, 0.74, z), cyl(0.14, 0.14, 0.012, INK, x - 0.63, 0.82, z, 24), cyl(0.03, 0.03, 0.014, 0xef476f, x - 0.63, 0.825, z, 12));
    S.push(cyl(0.07, 0.05, 0.22, 0x8ecae6, x + 0.75, 0.74, z, 14));
    for (let i = 0; i < 5; i++) {
      const a = i * 1.3, lx = x + 0.75 + Math.cos(a) * 0.05, lz = z + Math.sin(a) * 0.05, h = 0.2 + (i % 3) * 0.06;
      S.push(cyl(0.005, 0.005, h, C.leafDark, lx, 0.92, lz, 4));
      S.push(place(tint(new THREE.SphereGeometry(0.035, 8, 6), [0xef476f, 0xffd166, 0xff8a5b][i % 3]), lx, 0.94 + h, lz, 0, 0, 0, 1, 1.4, 1));
    }
    S.push(rb(0.2, 0.18, 0.14, 0.03, INK, x + 0.15, 0.74, z));
    // poster + prints
    S.push(rb(1.04, 1.34, 0.06, 0.02, C.frame, x - 0.2, 1.08, RZ1 - 0.035));
    // the art sits a centimeter proud of its frame, and is pulled forward in depth too, so they never fight
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 1.24), new THREE.MeshStandardMaterial({ map: posterTex(), roughness: 1, ...ART }));
    poster.position.set(x - 0.2, 1.75, RZ1 - 0.076); poster.rotation.y = Math.PI; group.add(poster);
    [[x + 0.8, 1.95, 0], [x + 0.8, 1.3, 1]].forEach(([px, py, k]) => {
      S.push(rb(0.5, 0.6, 0.04, 0.02, k ? C.wood : 0xfff6ea, px, py - 0.3, RZ1 - 0.02));
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.5), new THREE.MeshStandardMaterial({ map: printTex(k), roughness: 1, ...ART }));
      m.position.set(px, py, RZ1 - 0.052); m.rotation.y = Math.PI; group.add(m);
    });
  }

  // --- back left: a reading nook with the office pet, a mustard armchair, a side table and lamp, a gallery wall
  {
    const nookRug = new THREE.Mesh(new THREE.CircleGeometry(1.25, 48), new THREE.MeshStandardMaterial({ map: stripeRugTex('#ffd6a5', '#f4a261', '#fff6ea'), roughness: 1 }));
    nookRug.rotation.x = -Math.PI / 2; nookRug.position.set(-4.4, 0.007, 2.9); nookRug.receiveShadow = true; group.add(nookRug);
    armchair(S, -5.05, 3.45, 2.45, C.reading, 1.1);
    S.push(cyl(0.26, 0.26, 0.04, C.wood, -5.45, 0.56, 2.35, 20), cyl(0.03, 0.03, 0.56, INK, -5.45, 0, 2.35, 8), cyl(0.2, 0.22, 0.03, INK, -5.45, 0, 2.35, 16));
    S.push(cyl(0.07, 0.09, 0.2, 0xef476f, -5.5, 0.6, 2.3, 14), cyl(0.008, 0.008, 0.2, INK, -5.5, 0.8, 2.3, 4));
    const sh = new THREE.CylinderGeometry(0.1, 0.17, 0.18, 18, 1, true); place(sh, -5.5, 1.06, 2.3); S.push(tint(sh, 0xfff1c4));
    glows.push(place(new THREE.SphereGeometry(0.05, 10, 8), -5.5, 1.0, 2.3));
    S.push(rb(0.22, 0.05, 0.16, 0.01, 0x457b9d, -5.36, 0.6, 2.45, 0.4));
    S.push(cyl(0.035, 0.03, 0.08, 0xffd6a5, -5.32, 0.6, 2.22, 10));
    // gallery wall
    [[3.6, 1.95, 0.52, 0.66, 0], [2.75, 2.05, 0.42, 0.52, 2], [2.75, 1.45, 0.42, 0.36, 1], [1.95, 1.8, 0.48, 0.62, 0]].forEach(([pz, py, w, h, k], i) => {
      S.push(rb(0.03, h + 0.08, w + 0.08, 0.015, i % 2 ? C.wood : C.frame, -RW + 0.025, py - (h + 0.08) / 2, pz));
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: printTex(i === 3 ? 1 : k), roughness: 1, ...ART }));
      m.position.set(-RW + 0.052, py, pz); m.rotation.y = Math.PI / 2; group.add(m);
    });
    plant(S, r, 'monstera', -5.4, 1.25, 0.95, 0, C.potAlt);
  }

  // --- front left, by the glass corner: a big fig and a brass telescope trained on the Golden Gate
  plant(S, r, 'fig', -5.4, -3.65, 1.2);
  {
    const x = -4.25, z = -3.25, az = Math.atan2(-2113, -4924); // toward the bridge (see CITY_YAW)
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2;
      const leg = new THREE.CylinderGeometry(0.012, 0.016, 1.25, 6); leg.translate(0, 0.62, 0);
      G.push(place(tint(leg, C.woodDark), x + Math.cos(a) * 0.32, 0, z + Math.sin(a) * 0.32, -Math.sin(a) * 0.25, 0, Math.cos(a) * 0.25));
    }
    G.push(place(tint(new THREE.SphereGeometry(0.04, 10, 8), INK), x, 1.22, z));
    const tg = [
      tint(new THREE.CylinderGeometry(0.06, 0.05, 0.85, 16).rotateX(Math.PI / 2), 0xe9c46a),
      place(tint(new THREE.CylinderGeometry(0.075, 0.075, 0.12, 16).rotateX(Math.PI / 2), 0xd4a84a), 0, 0, -0.38),
      place(tint(new THREE.CylinderGeometry(0.065, 0.065, 0.03, 16).rotateX(Math.PI / 2), INK), 0, 0, -0.1),
      place(tint(new THREE.CylinderGeometry(0.03, 0.025, 0.14, 10).rotateX(Math.PI / 2), INK), 0, 0, 0.48),
    ];
    for (const g of tg) { g.rotateX(0.07); g.rotateY(az + Math.PI); g.translate(x, 1.28, z); G.push(g); }
  }

  // --- the office pet, asleep on its bed in the nook: a corgi or a cat (Settings → Game), each
  // with its own toys; both are built and one is shown, so switching is instant
  const corgi = buildCorgi(-3.75, 2.35, 0.35), cat = buildCat(-3.75, 2.35, 0.35);
  const dogToys: THREE.BufferGeometry[] = [], catToys: THREE.BufferGeometry[] = [];
  // the corgi's tennis ball and chewed rope toy
  dogToys.push(tint(place(new THREE.SphereGeometry(0.05, 12, 10), -3.37, 0.05, 2.72), 0xc6e45a));
  dogToys.push(place(tint(new THREE.TorusGeometry(0.07, 0.022, 6, 12), 0xf4a261), -3.4, 0.022, 1.95, Math.PI / 2));
  // the cat's ball of yarn (and a loose strand) and toy mouse
  catToys.push(tint(place(new THREE.SphereGeometry(0.055, 14, 12), -3.37, 0.055, 2.72), 0xe5989b));
  for (const [rx, rz] of [[0.4, 0.2], [1.2, -0.5], [-0.6, 1.1]]) catToys.push(tint(place(new THREE.TorusGeometry(0.056, 0.004, 4, 20), -3.37, 0.055, 2.72, rx, 0, rz), 0xc9707a));
  catToys.push(tint(place(new THREE.CylinderGeometry(0.004, 0.004, 0.3, 4), -3.25, 0.004, 2.84, 0, -0.81, Math.PI / 2), 0xc9707a)); // a loose strand along the floor
  // (the mouse: a grey felt body, pink ears and a string tail)
  catToys.push(tint(place(new THREE.SphereGeometry(0.04, 12, 8), -3.4, 0.025, 1.95, 0, 0.6, 0, 1.5, 0.7, 1), 0xa8a8b3));
  for (const s of [-1, 1]) catToys.push(tint(place(new THREE.CircleGeometry(0.016, 10), -3.36 + s * 0.012, 0.05, 1.93 + s * 0.016, 0, 0.6 + Math.PI / 2, 0), 0xf4a5a5));
  catToys.push(tint(place(new THREE.CylinderGeometry(0.003, 0.003, 0.12, 4), -3.48, 0.006, 2.0, Math.PI / 2, 0, 0.6 + Math.PI / 2), 0xf4a5a5));
  const toyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  // each pet and its toys together, so one can be shown and the other hidden
  const sets = { corgi: new THREE.Group(), cat: new THREE.Group() };
  sets.corgi.add(corgi.group, merged(dogToys, toyMat)); sets.cat.add(cat.group, merged(catToys, toyMat));
  group.add(sets.corgi, sets.cat);
  const pets = { corgi, cat };
  let pet: Pet = 'corgi';
  const setPet = (p: Pet) => { pet = p; sets.corgi.visible = p === 'corgi'; sets.cat.visible = p === 'cat'; };
  setPet('corgi');
  updaters.push((_dt, t) => pets[pet].update(t));

  // a few more plants round the room
  plant(S, r, 'snake', -2.6, -3.75, 0.9, 0, C.potAlt);
  plant(S, r, 'monstera', 2.35, -3.8, 0.8, 0, C.potBlue);
  plant(S, r, 'fig', -5.4, 4.0 - 0.3, 0.9, 0, C.pot);

  // fairy lights swagged along the back wall over the bar and the credenza
  const fairy: THREE.BufferGeometry[] = [];
  for (const [xa, xb] of [[-2.9, 0.5], [1.9, 4.4]]) {
    const n = Math.round((xb - xa) / 0.16);
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = xa + (xb - xa) * u, sag = Math.sin(u * Math.PI * 3) ** 2 * 0.12;
      S.push(cyl(0.004, 0.004, 0.02, INK, x, 2.86 - sag, RZ1 - 0.05, 3));
      fairy.push(place(new THREE.SphereGeometry(0.022, 6, 4), x, 2.85 - sag - 0.03, RZ1 - 0.05));
    }
  }
  const fairyMat = new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc870, emissiveIntensity: 1 });
  group.add(new THREE.Mesh(mergeSimple(fairy), fairyMat));
  // the pet's water bowl; a basket of throws by the reading chair
  // (an open bowl turned on a lathe, the water well below its rim so the two never fight)
  const bowl = new THREE.LatheGeometry([[0, 0.004], [0.085, 0.004], [0.11, 0.055], [0.118, 0.066], [0.106, 0.068], [0.088, 0.018], [0, 0.018]].map(([r, y]) => new THREE.Vector2(r, y)), 24);
  S.push(tint(place(bowl, -3.15, 0, 2.95), 0xef476f), tint(place(new THREE.CircleGeometry(0.1, 24), -3.15, 0.046, 2.95, -Math.PI / 2), 0x8ecae6));
  S.push(cyl(0.24, 0.2, 0.36, 0xe0b487, -4.15, 0, 3.95, 16), place(tint(new THREE.TorusGeometry(0.17, 0.06, 6, 14), 0xbde0fe), -4.15, 0.38, 3.95, Math.PI / 2 + 0.3), place(tint(new THREE.TorusGeometry(0.15, 0.06, 6, 14), 0xf7c6c7), -4.12, 0.42, 3.92, Math.PI / 2 - 0.2));
  // everything that glows: lamp bulbs (one mesh)
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xfff7d6, emissive: 0xffe08a, emissiveIntensity: 1.2 });
  const glowMesh = new THREE.Mesh(mergeSimple(glows), glowMat);
  group.add(glowMesh);
  void quality;
  return { glowMat, glint, fairyMat, bonsai, setPet };
}

// merge plain geometries (positions/normals/uvs only)
function mergeSimple(geos: THREE.BufferGeometry[]) {
  let n = 0; for (const g of geos) n += (g.index ? g.index.count : g.attributes.position.count);
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
  let o = 0;
  for (const g0 of geos) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    pos.set(g.attributes.position.array, o * 3); nrm.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return out;
}
