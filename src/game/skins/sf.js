// A fancy corner office ~150 m up in SoMa, looking out north-west over the city:
// the Golden Gate ahead-left with Marin behind it, Coit Tower, Transamerica and
// Alcatraz ahead-right, Salesforce Tower right next door.
// Units are meters; the office floor is y = 0, the street is y = -ELEV.
// Built to read as a cozy diorama rather than a photo: pastel houses, warm light.

import * as THREE from 'three';
import { box, canvasTexture, clamp, cyl, lerp, merged, noise2, place, radialSprite, rng, skyDome, speckle, tint, vc } from '../util.js';

const ELEV = 150;
const GROUND = -ELEV;
const SEA = GROUND - 2;
const RW = 6, RZ0 = -4.2, RZ1 = 4.2, RH = 3.3; // room

// --- time of day -------------------------------------------------------------
const PHASES = {
  dawn: { env: 0.45, top: 0x5a6aa8, mid: 0xf2bca2, bottom: 0x6a7a8a, sun: [0.95, 0.12, 0.2], sunColor: 0xffc49a, sunI: 1.6, hemi: [0xdfe6ff, 0x8a7066, 0.8], fog: 0xe8c0b0, fogD: 0.00011, water: 0x6a8aa8, lights: 0.35, room: 0.7 },
  day: { env: 0.6, top: 0x4a8ad8, mid: 0xcfe4f2, bottom: 0x8aa0b0, sun: [0.35, 0.8, -0.45], sunColor: 0xfff2dc, sunI: 2.4, hemi: [0xeaf2ff, 0x9a8a70, 1.0], fog: 0xcde0ec, fogD: 0.0001, water: 0x3f86a8, lights: 0, room: 0.55 },
  golden: { env: 0.5, top: 0x4f6eb0, mid: 0xf6c68a, bottom: 0x8a7a70, sun: [-0.44, 0.1, -0.9], sunColor: 0xffb468, sunI: 2.2, hemi: [0xffe2c0, 0x6a5a50, 0.85], fog: 0xf0c8a0, fogD: 0.00011, water: 0x5a7a98, lights: 0.25, room: 0.7 },
  dusk: { env: 0.22, top: 0x252a58, mid: 0xe8907a, bottom: 0x3a3048, sun: [-0.5, 0.02, -0.86], sunColor: 0xff8a5a, sunI: 0.9, hemi: [0xb0a0d0, 0x3a3040, 0.55], fog: 0x8a6a80, fogD: 0.00012, water: 0x3a4a6a, lights: 0.9, room: 1.0 },
  night: { env: 0.08, top: 0x070b1e, mid: 0x1c2848, bottom: 0x0a0c14, sun: [-0.3, 0.6, -0.7], sunColor: 0x9ab0e0, sunI: 0.35, hemi: [0x5a6a9a, 0x1a1a24, 0.2], fog: 0x18203a, fogD: 0.00012, water: 0x10182a, lights: 1.3, room: 1.25, moon: true },
};

export function phaseForHour(h) {
  if (h >= 5.5 && h < 8) return 'dawn';
  if (h >= 8 && h < 16.5) return 'day';
  if (h >= 16.5 && h < 19) return 'golden';
  if (h >= 19 && h < 20.5) return 'dusk';
  return 'night';
}

// --- geography -------------------------------------------------------------
const SF = [[900, 3200], [900, 400], [760, 0], [640, -600], [560, -950], [300, -1380], [-150, -1620], [-800, -1700], [-1500, -1760], [-2400, -1820], [-3200, -1900], [-4000, -1980], [-4550, -2120], [-5100, -1700], [-6000, -800], [-6800, 0], [-6800, 3200]];
const MARIN = [[-4600, -3350], [-3700, -3600], [-2700, -4100], [-2100, -4800], [-1900, -6000], [-2200, -11000], [-12000, -11000], [-12000, -2600], [-6200, -2700], [-5200, -3050]];
const EAST = [[5200, 3200], [5000, -800], [5600, -3500], [6400, -11000], [14000, -11000], [14000, 3200]];
const ISLANDS = [
  { x: -700, z: -3150, r: 130, h: 30 },   // Alcatraz
  { x: 2900, z: -650, r: 420, h: 110 },  // Yerba Buena
  { x: -1500, z: -5700, r: 950, h: 240 }, // Angel Island
];
const TREASURE = { x0: 2550, x1: 3450, z0: -1750, z1: -1080 };

function inPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

const HILLS = [
  [-280, -1360, 80, 230], [-1100, -1300, 85, 300], [-700, -700, 95, 360], [-2300, -1150, 105, 520],
  [-2900, 700, 260, 800], [-4200, -1450, 90, 600], [-1700, -200, 70, 600], [-3600, 0, 120, 900],
];
const n2 = noise2(21);

function landHeight(x, z) {
  let h = 4;
  for (const [hx, hz, hh, hr] of HILLS) h += hh * Math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / (hr * hr));
  return h + n2(x / 400, z / 400) * 10;
}

// height above the street datum (GROUND), or negative for sea floor
function terrain(x, z) {
  if (inPoly(x, z, SF)) {
    const edge = distToPoly(x, z, SF);
    return Math.min(landHeight(x, z), 2 + edge * 0.6);
  }
  if (inPoly(x, z, MARIN)) {
    const edge = distToPoly(x, z, MARIN);
    return Math.min(140 + n2(x / 900, z / 900) * 380 + n2(x / 300, z / 300) * 60, 3 + edge * 1.4);
  }
  if (inPoly(x, z, EAST)) {
    const edge = distToPoly(x, z, EAST);
    return Math.min(10 + Math.max(0, x - 7500) * 0.12 + n2(x / 700, z / 700) * 60, 2 + edge * 0.4);
  }
  if (x > TREASURE.x0 && x < TREASURE.x1 && z > TREASURE.z0 && z < TREASURE.z1) return 4;
  for (const is of ISLANDS) {
    const d = Math.hypot(x - is.x, z - is.z);
    if (d < is.r) return is.h * Math.cos((d / is.r) * Math.PI / 2) ** 0.8 + 2 + n2(x / 120, z / 120) * is.h * 0.2;
  }
  return -18;
}

function distToPoly(x, z, poly) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
  }
  return best;
}

const groundY = (x, z) => GROUND + Math.max(0, terrain(x, z));

// --- textures ----------------------------------------------------------------
function facadeTex(kind) {
  // one tile = 4 windows across x 4 floors; the top-left 6% is solid wall (roofs sample it)
  return canvasTexture(256, 256, (g, w, h) => {
    const wall = kind === 'glass' ? '#9fb4c4' : '#efe6d6';
    g.fillStyle = wall; g.fillRect(0, 0, w, h);
    for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) {
      const x = fx * 64 + 8, y = fy * 64 + 10;
      if (fx === 0 && fy === 0) continue;
      g.fillStyle = kind === 'glass' ? '#5a7a92' : '#6a7f90';
      g.fillRect(x, y, kind === 'glass' ? 56 : 46, kind === 'glass' ? 50 : 40);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x, y, kind === 'glass' ? 56 : 46, 6);
    }
  }, { repeat: null });
}

function litTex(seed) {
  const r = rng(seed);
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) {
      if ((fx === 0 && fy === 0) || r() < 0.55) continue;
      g.fillStyle = r.pick(['#ffd8a0', '#ffe8c0', '#fff4e0', '#ffc890', '#e0ecff']);
      g.fillRect(fx * 64 + 8, fy * 64 + 10, 50, 44);
    }
  });
}

function streetTex() {
  // one tile = one 100 m block with half a street around it
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#b8b2a8';
    g.fillRect(0, 0, w, 14); g.fillRect(0, 0, 14, h); g.fillRect(0, h - 14, w, 14); g.fillRect(w - 14, 0, 14, h);
    g.fillStyle = '#d8d0c4';
    g.fillRect(14, 14, w - 28, 6); g.fillRect(14, h - 20, w - 28, 6); g.fillRect(14, 14, 6, h - 28); g.fillRect(w - 20, 14, 6, h - 28);
  });
}

function streetLightTex() {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffb460';
    for (let i = 0; i < 8; i++) { g.fillRect(i * 32 + 12, 0, 6, 6); g.fillRect(0, i * 32 + 12, 6, 6); g.fillRect(i * 32 + 12, h - 6, 6, 6); g.fillRect(w - 6, i * 32 + 12, 6, 6); }
  });
}

function houseTex() {
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f8f4ec'; g.fillRect(0, 60, w, 6); g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h);
    for (const y of [16, 76]) for (const x of [18, 70]) {
      g.fillStyle = '#fbf8f0'; g.fillRect(x - 4, y - 4, 40, 40);
      g.fillStyle = '#4a5a6a'; g.fillRect(x, y, 32, 32);
    }
  });
}

function houseLitTex() {
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffcf8a';
    g.fillRect(18, 76, 32, 32); g.fillRect(70, 16, 32, 32);
  });
}

// --- builders ------------------------------------------------------------------
function buildTerrain(quality) {
  const X0 = -9000, X1 = 9000, Z0 = -9000, Z1 = 1600;
  const sx = quality === 'low' ? 180 : 300, sz = quality === 'low' ? 110 : 190;
  const geo = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, sx, sz);
  geo.rotateX(-Math.PI / 2);
  geo.translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrain(x, z);
    pos.setY(i, GROUND + h);
    const city = inPoly(x, z, SF) || inPoly(x, z, EAST) && x < 8000;
    const park = (x > -4900 && x < -3400 && z > -2100 && z < -1000) || inPoly(x, z, MARIN) || Math.hypot(x + 1500, z + 5700) < 950 || (Math.hypot(x + 2900, z - 700) < 500);
    // streets only in town; everything else samples the plain middle of a block
    if (city && !park && h > 0) uv.setXY(i, x / 100, -z / 100); else uv.setXY(i, 0.5, 0.5);
    if (h < 0) c.setHex(0x7a8a8a);
    else if (h < 5 && !city) c.setHex(0xe8d8b0);
    else if (park) c.setHex(0x8aa868).offsetHSL(0, 0, n2(x / 200, z / 200) * 0.08 - 0.04);
    else if (city) c.setHex(0xf0e8dc);
    else c.setHex(0xc8b890);
    if (inPoly(x, z, MARIN) && h > 120) c.lerp(new THREE.Color(0xb8a878), 0.4 * clamp((h - 120) / 300, 0, 1));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const st = streetTex(); st.wrapS = st.wrapT = THREE.RepeatWrapping;
  const sl = streetLightTex(); sl.wrapS = sl.wrapT = THREE.RepeatWrapping;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: st, emissiveMap: sl, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.95 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  return mesh;
}

function waterNormal() {
  const t = canvasTexture(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = Math.sin(x / w * Math.PI * 8 + Math.sin(y / h * Math.PI * 4) * 2) * 0.5 + Math.sin(y / h * Math.PI * 10 + x / w * Math.PI * 2) * 0.5;
      const b = Math.cos(y / h * Math.PI * 6 + Math.sin(x / w * Math.PI * 6)) * 0.5;
      const i = (y * w + x) * 4;
      img.data[i] = 128 + a * 50; img.data[i + 1] = 128 + b * 50; img.data[i + 2] = 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { srgb: false, repeat: [140, 140] });
  return t;
}

// Superellipse-ish tapered tower (Salesforce Tower)
function salesforceTower() {
  const g = new THREE.Group();
  const H = 326, W = 52;
  const geo = new THREE.CylinderGeometry(1, 1, H, 48, 40, false);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) + H / 2, z = p.getZ(i);
    const a = Math.atan2(z, x);
    const se = 1 / Math.pow(Math.abs(Math.cos(a)) ** 4 + Math.abs(Math.sin(a)) ** 4, 0.25);
    const t = y / H;
    let s = lerp(1, 0.78, t);
    if (t > 0.86) s *= Math.sqrt(Math.max(0.02, 1 - ((t - 0.86) / 0.14) ** 2)) * 0.9 + 0.1;
    const r = (W / 2) * s * lerp(se, 1, 0.25);
    const len = Math.hypot(x, z) || 1;
    p.setXYZ(i, (x / len) * r, y, (z / len) * r);
  }
  geo.computeVertexNormals();
  const tex = canvasTexture(64, 256, (c, w, h) => {
    c.fillStyle = '#c8d8e4'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#e8eef2'; for (let x = 0; x < w; x += 8) c.fillRect(x, 0, 3, h);
    c.fillStyle = 'rgba(80,110,140,0.25)'; for (let y = 0; y < h; y += 6) c.fillRect(0, y, w, 1);
  }, { repeat: [24, 30] });
  const lit = canvasTexture(64, 256, (c, w, h) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    const r = rng(5);
    for (let y = 0; y < h; y += 6) for (let x = 0; x < w; x += 8) if (r() < 0.45) { c.fillStyle = '#ffe2b0'; c.fillRect(x + 3, y, 5, 4); }
  }, { repeat: [24, 30] });
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: lit, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.25, metalness: 0.35 });
  const m = new THREE.Mesh(geo, mat);
  g.add(m);
  // the crown: an open lattice that glows at night
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(13, 19.5, 38, 32, 6, true), new THREE.MeshStandardMaterial({
    color: 0xe8eef0, emissive: 0xfff0d8, emissiveIntensity: 0, transparent: true, opacity: 0.85, side: THREE.DoubleSide,
    alphaMap: canvasTexture(64, 64, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; for (let x = 0; x < w; x += 8) c.fillRect(x, 0, 2, h); for (let y = 0; y < h; y += 8) c.fillRect(0, y, w, 2); }, { repeat: [12, 4], srgb: false }),
  }));
  crown.position.y = H - 30;
  g.add(crown);
  g.userData.night = [mat, crown.material];
  return g;
}

function transamerica() {
  const g = new THREE.Group();
  const H = 260, B = 50;
  const geo = new THREE.ConeGeometry(B * 0.7071, H, 4, 1, false, Math.PI / 4);
  geo.translate(0, H / 2, 0);
  const tex = canvasTexture(128, 512, (c, w, h) => {
    c.fillStyle = '#f4efe6'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#9aa6b0'; for (let y = 6; y < h; y += 10) for (let x = 4; x < w; x += 10) c.fillRect(x, y, 5, 6);
  }, { repeat: [1, 1] });
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  g.add(new THREE.Mesh(geo, mat));
  // the wings, east and west
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(9, 70, 14), new THREE.MeshStandardMaterial({ color: 0xf0ebe2, roughness: 0.6 }));
    wing.position.set(s * (B * 0.18 + 2), 150, 0);
    g.add(wing);
  }
  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.5, 60, 4), new THREE.MeshStandardMaterial({ color: 0xe8e4dc, emissive: 0xff3a2a, emissiveIntensity: 0 }));
  spire.position.y = H + 20; g.add(spire);
  g.userData.night = [spire.material];
  return g;
}

function coitTower(base) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xf2e8d6, roughness: 0.7 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.4, 64, 24), mat);
  shaft.position.y = 32; g.add(shaft);
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.8, 56, 0.8), new THREE.MeshStandardMaterial({ color: 0xe0d4c0, roughness: 0.8 }));
    f.position.set(Math.cos(a) * 7.2, 30, Math.sin(a) * 7.2); g.add(f);
  }
  const top = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 7.6, 6, 24), new THREE.MeshStandardMaterial({ color: 0x5a4a3a, emissive: 0xffd8a0, emissiveIntensity: 0 }));
  top.position.y = 60; g.add(top);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(7.0, 7.8, 3, 24), mat); cap.position.y = 64.5; g.add(cap);
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(14, 16, 6, 24), mat); plinth.position.y = 1; g.add(plinth);
  g.position.copy(base);
  g.userData.night = [top.material];
  return g;
}

function ferryBuilding(base) {
  const g = new THREE.Group();
  const facade = canvasTexture(512, 64, (c, w, h) => {
    c.fillStyle = '#efe2c8'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#7a6a5a';
    for (let x = 6; x < w; x += 16) { c.beginPath(); c.arc(x + 5, 24, 5, Math.PI, 0); c.fill(); c.fillRect(x, 24, 10, 22); }
    c.fillStyle = '#c8b090'; c.fillRect(0, 0, w, 6); c.fillRect(0, 52, w, 4);
  });
  const mat = new THREE.MeshStandardMaterial({ map: facade, roughness: 0.7 });
  const hall = new THREE.Mesh(new THREE.BoxGeometry(200, 16, 32), [mat, mat, new THREE.MeshStandardMaterial({ color: 0x8a6a5a, roughness: 0.8 }), mat, mat, mat]);
  hall.position.y = 8; g.add(hall);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9a7a66, roughness: 0.8 });
  const stone = new THREE.MeshStandardMaterial({ color: 0xf0e4cc, roughness: 0.7 });
  const tiers = [[16, 30], [13, 14], [11, 12], [8, 10], [6, 6]];
  let y = 16;
  for (const [w, h] of tiers) { const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), stone); t.position.y = y + h / 2; g.add(t); y += h; }
  const dome = new THREE.Mesh(new THREE.ConeGeometry(4, 8, 8), roofMat); dome.position.y = y + 4; g.add(dome);
  const clock = canvasTexture(64, 64, (c, w) => { c.fillStyle = '#fbf6e8'; c.beginPath(); c.arc(32, 32, 30, 0, 7); c.fill(); c.strokeStyle = '#222'; c.lineWidth = 3; c.beginPath(); c.moveTo(32, 32); c.lineTo(32, 10); c.moveTo(32, 32); c.lineTo(46, 36); c.stroke(); });
  const clockMat = new THREE.MeshStandardMaterial({ map: clock, emissive: 0xfff0c8, emissiveIntensity: 0 });
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.CircleGeometry(4.5, 20), clockMat);
    const a = i * Math.PI / 2;
    f.position.set(Math.sin(a) * 6.6, 16 + 30 + 7, Math.cos(a) * 6.6); f.rotation.y = a; g.add(f);
  }
  g.position.copy(base);
  g.rotation.y = -0.5;
  g.userData.night = [clockMat];
  return g;
}

// A suspension bridge between two tower points on the water.
function suspensionSpan({ a, b, towerH, deckY, color, towerStyle, cableR, suspenderEvery = 18, cars = 0 }) {
  const g = new THREE.Group();
  const dir = new THREE.Vector3().subVectors(b, a); const len = dir.length(); dir.normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.2 });
  const deckW = 27;
  // deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 7, len + 400), mat);
  deck.position.copy(a).addScaledVector(dir, len / 2); deck.position.y = deckY;
  deck.rotation.y = Math.atan2(dir.x, dir.z);
  g.add(deck);
  const towers = [];
  for (const p of [a, b]) {
    const t = new THREE.Group();
    t.position.set(p.x, SEA, p.z); t.rotation.y = Math.atan2(dir.x, dir.z) + Math.PI / 2;
    const legH = towerH - SEA + 2;
    for (const s of [-1, 1]) {
      const legGeo = towerStyle === 'deco' ? new THREE.BoxGeometry(10, legH, 11) : new THREE.BoxGeometry(7, legH, 7);
      legGeo.translate(0, legH / 2, 0);
      // taper
      const lp = legGeo.attributes.position;
      for (let i = 0; i < lp.count; i++) { const k = 1 - lp.getY(i) / legH * 0.35; lp.setX(i, lp.getX(i) * k); lp.setZ(i, lp.getZ(i) * k); }
      legGeo.computeVertexNormals();
      const leg = new THREE.Mesh(legGeo, mat);
      leg.position.z = s * (deckW / 2 + 1);
      t.add(leg);
    }
    const struts = towerStyle === 'deco' ? [0.62, 0.76, 0.88, 0.99] : [0.55, 0.75, 0.97];
    for (const f of struts) {
      const sy = (deckY - SEA) + (legH - (deckY - SEA)) * f;
      const st = new THREE.Mesh(new THREE.BoxGeometry(towerStyle === 'deco' ? 8 : 5, towerStyle === 'deco' ? 9 : 5, deckW + 4), mat);
      st.position.y = sy; t.add(st);
    }
    if (towerStyle !== 'deco') {
      // X-bracing on the Bay Bridge towers
      const lo = deckY - SEA + 10, hi = legH - 6;
      for (const s of [-1, 1]) {
        const br = new THREE.Mesh(new THREE.BoxGeometry(2, Math.hypot(hi - lo, deckW) , 2), mat);
        br.position.y = (lo + hi) / 2; br.rotation.x = s * Math.atan2(deckW, hi - lo); t.add(br);
      }
    }
    const pier = new THREE.Mesh(new THREE.BoxGeometry(22, 14, deckW + 22), new THREE.MeshStandardMaterial({ color: 0xb8b0a4, roughness: 0.9 }));
    pier.position.y = 2; t.add(pier);
    g.add(t); towers.push(t);
  }
  // cables: main span sags between tower tops, side spans fall to the anchorages
  const topY = towerH;
  const cableMat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0 });
  const sus = [];
  const lights = [];
  for (const s of [-1, 1]) {
    const pts = [];
    const off = side.clone().multiplyScalar(s * (deckW / 2 + 1));
    const ext = 0.38;
    for (let i = -10; i <= 50; i++) {
      const u = i / 40; // 0..1 is main span
      const p = a.clone().addScaledVector(dir, u * len).add(off);
      let y;
      if (u < 0) y = topY + (deckY + 4 - topY) * clamp(-u / ext, 0, 1);
      else if (u > 1) y = topY + (deckY + 4 - topY) * clamp((u - 1) / ext, 0, 1);
      else y = deckY + 6 + (topY - deckY - 6) * (4 * (u - 0.5) ** 2);
      p.y = y; pts.push(p);
      if (u > 0 && u < 1) {
        for (let k = 0; k < 2; k++) {
          const uu = u + k * 0.0125;
          const q = a.clone().addScaledVector(dir, uu * len).add(off);
          const yy = deckY + 6 + (topY - deckY - 6) * (4 * (uu - 0.5) ** 2);
          sus.push(q.x, yy, q.z, q.x, deckY + 3, q.z);
        }
      }
      if (i % 2 === 0) lights.push(p.clone());
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, cableR, 6), cableMat);
    g.add(cable);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sus, 3));
  const suspenders = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.75 }));
  g.add(suspenders);
  // little lights along the cables for the evening
  const lg = new THREE.BufferGeometry(); lg.setFromPoints(lights);
  const cableLights = new THREE.Points(lg, new THREE.PointsMaterial({ color: 0xfff2d8, size: 3.2, sizeAttenuation: false, transparent: true, opacity: 0 }));
  g.add(cableLights);
  g.userData = { night: [cableMat], cableLights, dir, a, len, deckY, side, deckW };
  return g;
}

function trafficOn(paths, count, r) {
  // paths: [{ a, b, laneOffsets: [..] , y }]
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 1.6, 4.6), new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.2 }), count);
  const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(2.8, 1.2, 1.2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), count);
  const cars = [];
  const pal = [0xe8e4dc, 0x2a2a2e, 0xb8332e, 0x8a9aa8, 0x2a4a7a, 0xf0c040, 0x6a8a5a, 0xc8b89a];
  for (let i = 0; i < count; i++) {
    const p = paths[i % paths.length];
    const lane = r.pick(p.lanes);
    cars.push({ p, lane, u: r(), speed: r.range(14, 24) / p.len * (lane > 0 ? 1 : -1) });
    body.setColorAt(i, new THREE.Color(r.pick(pal)));
    lights.setColorAt(i, new THREE.Color(lane > 0 ? 0xfff2c8 : 0xff4030));
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  const update = (dt) => {
    cars.forEach((c, i) => {
      c.u = (c.u + c.speed * dt + 1) % 1;
      const dir = new THREE.Vector3().subVectors(c.p.b, c.p.a);
      v.copy(c.p.a).addScaledVector(dir, c.u);
      const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
      v.addScaledVector(side, c.lane * 3.2); v.y = c.p.y ?? groundY(v.x, v.z) + 1;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dir.x, dir.z));
      m.compose(v, q, s); body.setMatrixAt(i, m); lights.setMatrixAt(i, m);
    });
    body.instanceMatrix.needsUpdate = true; lights.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return { body, lights, update };
}

function sailboat(r) {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.CapsuleGeometry(1.4, 7, 4, 8), new THREE.MeshStandardMaterial({ color: r.pick([0xffffff, 0xf4efe6, 0x2a4a7a, 0xb8332e]), roughness: 0.5 }));
  hull.rotation.x = Math.PI / 2; hull.scale.set(1, 1, 0.5); g.add(hull);
  const sail = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 1), new THREE.Vector2(0, 14), new THREE.Vector2(5, 1)])), new THREE.MeshStandardMaterial({ color: 0xfffaf2, side: THREE.DoubleSide, roughness: 0.8 }));
  sail.rotation.y = Math.PI / 2; g.add(sail);
  if (r() < 0.4) {
    const jib = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 1), new THREE.Vector2(0, 11), new THREE.Vector2(-4, 1)])), new THREE.MeshStandardMaterial({ color: r.pick([0xff7a5a, 0x5ab0e8, 0xf6d04a]), side: THREE.DoubleSide }));
    jib.rotation.y = Math.PI / 2; g.add(jib);
  }
  return g;
}

function ferryBoat() {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(9, 4, 34), new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.5 }));
  hull.position.y = 1; g.add(hull);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(9.2, 1, 34.2), new THREE.MeshStandardMaterial({ color: 0x2a6a5a, roughness: 0.5 }));
  stripe.position.y = 1.2; g.add(stripe);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(7, 3.5, 22), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe0b0, emissiveIntensity: 0, roughness: 0.4 }));
  cabin.position.y = 4.7; g.add(cabin);
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(14, 90), new THREE.MeshBasicMaterial({ map: radialSprite('rgba(255,255,255,0.7)', 'rgba(255,255,255,0)'), transparent: true, depthWrite: false }));
  wake.rotation.x = -Math.PI / 2; wake.position.set(0, -0.6, -55); g.add(wake);
  g.userData.night = [cabin.material];
  return g;
}

function containerShip(r) {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(32, 12, 220), new THREE.MeshStandardMaterial({ color: 0x2a3440, roughness: 0.6 }));
  hull.position.y = 2; g.add(hull);
  const red = new THREE.Mesh(new THREE.BoxGeometry(32.2, 3, 220.2), new THREE.MeshStandardMaterial({ color: 0x9a2a22 }));
  red.position.y = -2.5; g.add(red);
  const cont = [];
  for (let z = -90; z < 80; z += 14) for (let x = -12; x <= 12; x += 6) cont.push(box(5.6, 2.6 * r.int(2, 4), 12.5, r.pick([0xb8332e, 0x2a6aa8, 0xe8a030, 0x3a8a5a, 0xd8d0c0, 0x6a4a8a]), x, 8, z));
  g.add(merged(cont, vc({ roughness: 0.8 }), { cast: false, receive: false }));
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(30, 18, 14), new THREE.MeshStandardMaterial({ color: 0xf0ece4 }));
  bridge.position.set(0, 16, 95); g.add(bridge);
  return g;
}

function gull() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.45, 4, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
  body.rotation.x = Math.PI / 2; g.add(body);
  const wingShape = new THREE.Shape([new THREE.Vector2(0, -0.15), new THREE.Vector2(0.9, 0.05), new THREE.Vector2(0.95, 0.15), new THREE.Vector2(0, 0.18)]);
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xe8ecef, side: THREE.DoubleSide, roughness: 0.6 });
  const tipMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    const w = new THREE.Mesh(new THREE.ShapeGeometry(wingShape), wingMat);
    w.rotation.x = -Math.PI / 2; w.scale.x = s;
    const tip = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.15), tipMat);
    tip.rotation.x = -Math.PI / 2; tip.position.set(s * 0.85, 0.005, -0.1);
    pivot.add(w, tip); g.add(pivot);
    g.userData[s < 0 ? 'l' : 'r'] = pivot;
  }
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 6), new THREE.MeshStandardMaterial({ color: 0xf0b030 }));
  beak.rotation.x = Math.PI / 2; beak.position.z = 0.38; g.add(beak);
  g.scale.setScalar(1.4);
  return g;
}

// --- interior ------------------------------------------------------------------
function oakTex() {
  return canvasTexture(512, 512, (g, w, h) => {
    const r = rng(31);
    for (let row = 0; row < 8; row++) {
      let x = -r() * 200;
      while (x < w) {
        const len = 160 + r() * 200;
        const l = r.range(-0.06, 0.06);
        const c = new THREE.Color(0xc8945a).offsetHSL(0, 0, l);
        g.fillStyle = `#${c.getHexString()}`; g.fillRect(x, row * 64, len, 64);
        g.strokeStyle = 'rgba(80,40,10,0.12)';
        for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(x, row * 64 + 8 + k * 9 + r() * 4); g.bezierCurveTo(x + len / 3, row * 64 + 10 + k * 9, x + 2 * len / 3, row * 64 + 6 + k * 9, x + len, row * 64 + 8 + k * 9); g.stroke(); }
        g.fillStyle = 'rgba(60,30,10,0.35)'; g.fillRect(x, row * 64, 2, 64);
        x += len;
      }
      g.fillStyle = 'rgba(60,30,10,0.3)'; g.fillRect(0, row * 64, w, 2);
    }
  }, { repeat: [3, 3] });
}

function rugTex() {
  return canvasTexture(512, 512, (g, w) => {
    speckle(g, w, w, '#e8dcc8', 0.08, 30000, 1.2, 14);
    g.strokeStyle = '#c8a078'; g.lineWidth = 18; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 30, 0, 7); g.stroke();
    g.strokeStyle = '#7a9a8a'; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 60, 0, 7); g.stroke();
    g.fillStyle = 'rgba(200,140,100,0.25)';
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.beginPath(); g.arc(w / 2 + Math.cos(a) * 160, w / 2 + Math.sin(a) * 160, 18, 0, 7); g.fill(); }
  });
}

function slatTex() {
  return canvasTexture(256, 64, (g, w, h) => {
    g.fillStyle = '#3a2a1e'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { g.fillStyle = x % 32 ? '#b88454' : '#c0905e'; g.fillRect(x + 2, 0, 12, h); }
  }, { repeat: [RW * 2 / 1.2, (RZ1 - RZ0) / 0.3] });
}

function neonTex(text) {
  return canvasTexture(512, 128, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.font = 'italic 600 72px "Brush Script MT", "Snell Roundhand", cursive'; g.textAlign = 'center';
    g.shadowColor = '#ff7ab0'; g.shadowBlur = 24; g.fillStyle = '#ffd0e4'; g.fillText(text, w / 2, 88); g.fillText(text, w / 2, 88);
  });
}

function buildInterior(group, statics, glossies, updaters, r) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(RW * 2, RZ1 - RZ0), new THREE.MeshStandardMaterial({ map: oakTex(), roughness: 0.45, metalness: 0 }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = (RZ0 + RZ1) / 2; floor.receiveShadow = true; group.add(floor);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.9, 64), new THREE.MeshStandardMaterial({ map: rugTex(), roughness: 1 }));
  rug.rotation.x = -Math.PI / 2; rug.position.y = 0.004; rug.receiveShadow = true; group.add(rug);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(RW * 2, RZ1 - RZ0), new THREE.MeshStandardMaterial({ map: slatTex(), roughness: 0.7 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, RH, (RZ0 + RZ1) / 2); group.add(ceil);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf2ede4, roughness: 0.9 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(RW * 2, RH), wallMat); back.position.set(0, RH / 2, RZ1); back.rotation.y = Math.PI; group.add(back);
  const right = new THREE.Mesh(new THREE.PlaneGeometry(RZ1 - RZ0, RH), wallMat); right.position.set(RW, RH / 2, (RZ0 + RZ1) / 2); right.rotation.y = -Math.PI / 2; group.add(right);
  // left: glass for the front half (corner office), wall behind
  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(RZ1 - 0.6, RH), wallMat); leftWall.position.set(-RW, RH / 2, (0.6 + RZ1) / 2 + 0.0); leftWall.rotation.y = Math.PI / 2; group.add(leftWall);

  // glass + black mullions
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, roughness: 0.02, metalness: 0, depthWrite: false });
  const g1 = new THREE.Mesh(new THREE.PlaneGeometry(RW * 2, RH), glassMat); g1.position.set(0, RH / 2, RZ0); group.add(g1);
  const g2 = new THREE.Mesh(new THREE.PlaneGeometry(0.6 - RZ0, RH), glassMat); g2.position.set(-RW, RH / 2, (RZ0 + 0.6) / 2); g2.rotation.y = Math.PI / 2; group.add(g2);
  for (let x = -RW; x <= RW + 0.01; x += 1.5) glossies.push(box(0.06, RH, 0.08, 0x1a1a1c, x, 0, RZ0));
  for (let z = RZ0 + 1.2; z <= 0.61; z += 1.2) glossies.push(box(0.08, RH, 0.06, 0x1a1a1c, -RW, 0, z));
  glossies.push(box(RW * 2, 0.08, 0.1, 0x1a1a1c, 0, 0, RZ0), box(RW * 2, 0.1, 0.1, 0x1a1a1c, 0, RH - 0.1, RZ0));
  glossies.push(box(0.1, 0.08, 0.6 - RZ0, 0x1a1a1c, -RW, 0, (RZ0 + 0.6) / 2));

  // pendant lights: long black bars with warm undersides
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xfff2dc, emissive: 0xffd8a0, emissiveIntensity: 1.6 });
  for (const [x, z] of [[0, -1.2], [0, 1.6], [3.6, 0.6]]) {
    glossies.push(box(2.2, 0.05, 0.08, 0x141414, x, RH - 0.95, z));
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.01, 0.05), glowMat); strip.position.set(x, RH - 0.955, z); group.add(strip);
    glossies.push(cyl(0.003, 0.003, 0.9, 0x111111, x - 0.9, RH - 0.9, z, 4), cyl(0.003, 0.003, 0.9, 0x111111, x + 0.9, RH - 0.9, z, 4));
  }

  // lounge: a sofa, two chairs, coffee table with a bonsai
  const leather = 0xb07a4a, oak = 0x9a6a3e;
  statics.push(box(2.2, 0.4, 0.9, leather, 4.6, 0.12, -1.6, Math.PI / 2), box(2.2, 0.45, 0.2, leather, 5.05, 0.45, -1.6, Math.PI / 2));
  statics.push(box(0.2, 0.3, 0.9, leather, 4.6, 0.45, -2.6, Math.PI / 2), box(0.2, 0.3, 0.9, leather, 4.6, 0.45, -0.6, Math.PI / 2));
  for (const z of [-2.5, -0.7]) for (const x of [4.25, 4.95]) glossies.push(cyl(0.02, 0.02, 0.12, 0x1a1a1a, x, 0, z, 6));
  statics.push(box(1.2, 0.05, 0.7, oak, 3.5, 0.42, -1.6), box(0.05, 0.42, 0.6, oak, 3.0, 0, -1.6), box(0.05, 0.42, 0.6, oak, 4.0, 0, -1.6));
  // books
  for (let i = 0; i < 3; i++) statics.push(box(0.3, 0.04, 0.22, r.pick([0x2a4a6a, 0xc84a3a, 0xe8d8b0]), 3.2, 0.47 + i * 0.04, -1.75, r() * 0.3));
  // the bonsai
  statics.push(box(0.26, 0.06, 0.16, 0x3a3a3a, 3.75, 0.47, -1.5));
  statics.push(place(tint(new THREE.CylinderGeometry(0.012, 0.025, 0.16, 6), 0x5a4030), 3.74, 0.6, -1.5, 0, 0, 0.35));
  for (const [dx, dy, s] of [[-0.05, 0.69, 0.07], [0.04, 0.72, 0.06], [-0.01, 0.76, 0.05]]) statics.push(place(tint(new THREE.IcosahedronGeometry(s, 1), 0x4a7a3a), 3.75 + dx, dy, -1.5, 0, 0, 0, 1.4, 0.55, 1.2));
  for (const [x, z, a] of [[2.9, -2.9, 0.6], [2.9, -0.3, -0.6]]) {
    statics.push(box(0.75, 0.38, 0.75, 0xd8c8a8, x, 0.06, z, a), box(0.75, 0.45, 0.14, 0xd8c8a8, x - Math.sin(a + Math.PI / 2) * 0.0, 0.42, z + 0.3 * Math.cos(a), a));
    for (const [dx, dz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) glossies.push(cyl(0.015, 0.015, 0.08, 0x111111, x + dx, 0, z + dz, 6));
  }

  // espresso bar behind the player, kombucha on tap
  statics.push(box(3.2, 0.95, 0.65, 0xf4f0e8, -1.2, 0, RZ1 - 0.35), box(3.3, 0.04, 0.7, 0x3a3a3c, -1.2, 0.95, RZ1 - 0.35));
  glossies.push(box(0.42, 0.42, 0.38, 0xc8ccd0, -2.1, 0.99, RZ1 - 0.4), box(0.36, 0.08, 0.2, 0x1a1a1a, -2.1, 1.12, RZ1 - 0.2));
  for (let i = 0; i < 3; i++) glossies.push(cyl(0.015, 0.015, 0.2, 0xc8a060, -0.6 + i * 0.25, 1.0, RZ1 - 0.6, 8));
  for (let i = 0; i < 6; i++) glossies.push(cyl(0.04, 0.035, 0.1, 0xf4ede0, -1.3 + i * 0.1, 0.99, RZ1 - 0.25, 10));
  // shelf of plants + books on the right wall
  statics.push(box(0.35, 1.9, 2.6, oak, RW - 0.2, 0, 2.2));
  for (let s = 0; s < 4; s++) for (let i = 0; i < 9; i++) if (r() < 0.75) statics.push(box(0.22, r.range(0.22, 0.32), 0.05, r.pick([0x2a4a6a, 0xc84a3a, 0xe8d8b0, 0x5a7a4a, 0xd89a4a, 0x8a5a8a]), RW - 0.25, 0.1 + s * 0.46, 1.1 + i * 0.12 + r() * 0.05));
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshBasicMaterial({ map: neonTex('stay curious'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  neon.position.set(RW - 0.01, 2.4, 2.2); neon.rotation.y = -Math.PI / 2; group.add(neon);

  // big plants
  const plant = (x, z, s, kind) => {
    statics.push(cyl(0.24 * s, 0.18 * s, 0.5 * s, kind === 'fig' ? 0xe8e2d8 : 0x3a3a3c, x, 0, z, 18));
    statics.push(cyl(0.02 * s, 0.03 * s, 1.2 * s, 0x5a4030, x, 0.4 * s, z, 6));
    const leaves = kind === 'fig' ? 26 : 14;
    for (let k = 0; k < leaves; k++) {
      const a = r() * Math.PI * 2, y = (kind === 'fig' ? 0.9 + r() * 1.0 : 0.55 + r() * 0.45) * s, rad = (kind === 'fig' ? 0.15 + r() * 0.2 : 0.2 + r() * 0.35) * s;
      const leaf = new THREE.SphereGeometry((kind === 'fig' ? 0.1 : 0.17) * s, 8, 6);
      place(leaf, x + Math.cos(a) * rad, y, z + Math.sin(a) * rad, r() * 0.8, a, r() * 0.8, 1, 0.25, 1.4);
      statics.push(tint(leaf, new THREE.Color(kind === 'fig' ? 0x4a7a32 : 0x3a6a3a).offsetHSL(0, 0, r.range(-0.05, 0.06)).getHex()));
    }
  };
  plant(-5.4, -3.6, 1.15, 'fig'); plant(5.4, -3.7, 1, 'monstera'); plant(5.3, 3.6, 1.1, 'fig'); plant(-5.3, 3.5, 1, 'monstera');

  // a corgi, asleep on its bed
  const dog = new THREE.Group();
  const fur = new THREE.MeshStandardMaterial({ color: 0xd8883a, roughness: 0.9 });
  const white = new THREE.MeshStandardMaterial({ color: 0xfbf4ea, roughness: 0.9 });
  const bed = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.1, 10, 28), new THREE.MeshStandardMaterial({ color: 0x8a9a7a, roughness: 1 }));
  bed.rotation.x = Math.PI / 2; bed.position.y = 0.08; dog.add(bed);
  const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 24), new THREE.MeshStandardMaterial({ color: 0xc8d4b8, roughness: 1 })); cushion.position.y = 0.04; dog.add(cushion);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.26, 6, 12), fur); torso.rotation.set(0, 0.6, Math.PI / 2); torso.position.set(0, 0.17, 0); torso.scale.set(1, 1, 0.9); dog.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 12), fur); head.position.set(0.2, 0.16, 0.13); dog.add(head);
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), white); snout.scale.set(1.3, 0.8, 1); snout.position.set(0.27, 0.13, 0.18); dog.add(snout);
  for (const s of [-1, 1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 8), fur); ear.position.set(0.18 + s * 0.04, 0.25, 0.1 + s * 0.05); ear.rotation.z = -s * 0.3; dog.add(ear); }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshStandardMaterial({ color: 0x111111 })); nose.position.set(0.33, 0.14, 0.2); dog.add(nose);
  dog.position.set(-3.8, 0, 2.4); dog.rotation.y = 0.9;
  dog.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  group.add(dog);
  updaters.push((dt, t) => { const b = 1 + Math.sin(t * 1.4) * 0.03; torso.scale.set(b, 1, 0.9 * b); head.position.y = 0.16 + Math.sin(t * 1.4) * 0.003; });
}

// --- the city -----------------------------------------------------------------------
// The city is turned (CITY_YAW) so we look roughly north-west: the Golden Gate
// ahead-left with Marin behind it, Coit Tower, Transamerica and Alcatraz ahead-right.
export const CITY_YAW = -0.62;

function buildCity(parent, updaters, quality, r) {
  const night = [];
  const group = new THREE.Group();
  group.rotation.y = CITY_YAW;
  parent.add(group);
  const terrainMesh = buildTerrain(quality);
  group.add(terrainMesh);
  night.push({ mat: terrainMesh.material, max: 0.9 });

  const waterMat = new THREE.MeshStandardMaterial({ color: 0x3f86a8, roughness: 0.18, metalness: 0.1, normalMap: waterNormal(), normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.0 });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), waterMat);
  water.rotation.x = -Math.PI / 2; water.position.y = SEA;
  group.add(water);
  updaters.push((dt, t) => { waterMat.normalMap.offset.set(t * 0.004, t * 0.0025); });

  // towers (FiDi + SoMa + a few in Oakland)
  const facade = facadeTex('stone'), glass = facadeTex('glass');
  for (const t of [facade, glass]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  const lit = litTex(3); lit.wrapS = lit.wrapT = THREE.RepeatWrapping;
  const towerGeos = { stone: [], glass: [] };
  const roofs = [];
  const landmarks = [[300, -500, 70], [-200, -1050, 60], [-150, -760, 45], [520, -950, 140], [0, 0, 140]];
  const occupied = (x, z) => landmarks.some(([lx, lz, lr]) => Math.hypot(x - lx, z - lz) < lr);
  const addTower = (x, z, w, d, h, kind, colHex) => {
    const gy = groundY(x, z);
    const geo = new THREE.BoxGeometry(w, h, d);
    const uv = geo.attributes.uv, nrm = geo.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      const nx = nrm.getX(i), ny = nrm.getY(i);
      if (Math.abs(ny) > 0.5) { uv.setXY(i, 0.03, 0.97); continue; }
      const along = Math.abs(nx) > 0.5 ? d : w;
      uv.setXY(i, uv.getX(i) * along / 14, uv.getY(i) * h / 14);
    }
    place(geo, x, gy + h / 2, z);
    tint(geo, colHex);
    towerGeos[kind].push(geo);
    // rooftop clutter
    const top = gy + h;
    if (w > 18) {
      roofs.push(box(w * 0.4, 3, d * 0.3, 0xb8b4ac, x + w * 0.15, top, z - d * 0.1));
      if (r() < 0.5) roofs.push(box(4, 2, 4, 0x9a968e, x - w * 0.3, top, z + d * 0.3));
      if (r() < 0.25) roofs.push(box(w * 0.7, 0.3, d * 0.6, 0x8aa868, x - w * 0.1, top, z));
      if (r() < 0.18) roofs.push(cyl(6, 6, 0.3, 0x5a5a5a, x, top, z, 16));
      if (h > 60) roofs.push(box(w + 1, 1.2, d + 1, new THREE.Color(colHex).offsetHSL(0, 0, -0.1).getHex(), x, top - 1.2, z));
    }
  };
  const towerColors = [0xf4ece0, 0xeadcc6, 0xe0d0b8, 0xd8c8b0, 0xf2e8dc, 0xc8b8a0, 0xdcd4cc, 0xe8d4c0];
  for (let bx = -500; bx <= 700; bx += 100) for (let bz = -1150; bz <= 400; bz += 100) {
    for (let lx = 0; lx < 2; lx++) for (let lz = 0; lz < 2; lz++) {
      const x = bx + 25 + lx * 50 + r.range(-4, 4), z = bz + 25 + lz * 50 + r.range(-4, 4);
      if (terrain(x, z) < 1 || distToPoly(x, z, SF) < 30 || occupied(x, z)) continue;
      if (z > -60 && Math.abs(x) < 160) continue; // keep the foreground open under the window
      const d = Math.hypot(x - 150, z + 550);
      const core = Math.exp(-(d * d) / (520 * 520));
      let h = 18 + core * r.range(80, 190) + r.range(0, 30);
      if (z > -250 && Math.abs(x) < 300) h = Math.min(h, 110);
      const kind = core > 0.35 && r() < 0.5 ? 'glass' : 'stone';
      const w = r.range(26, 44), dd = r.range(26, 44);
      if (h > 120 && r() < 0.5) {
        // setback tower
        addTower(x, z, w, dd, h * 0.4, kind, r.pick(towerColors));
        addTower(x, z, w * 0.72, dd * 0.72, h, kind, r.pick(towerColors));
      } else addTower(x, z, w, dd, h, kind, kind === 'glass' ? 0xdce8f0 : r.pick(towerColors));
    }
  }
  // 555 California: dark, tall, serrated
  addTower(-150, -760, 40, 40, 237, 'glass', 0x6a4a44);
  // Oakland skyline, far right
  for (let i = 0; i < 40; i++) {
    const x = r.range(5600, 6800), z = r.range(-1000, 300);
    addTower(x, z, r.range(20, 40), r.range(20, 40), r.range(20, 120), r() < 0.5 ? 'glass' : 'stone', r.pick(towerColors));
  }
  const stoneMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: facade, emissiveMap: lit, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.75 });
  const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: glass, emissiveMap: lit, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.2, metalness: 0.45 });
  group.add(merged(towerGeos.stone, stoneMat, { cast: false, receive: false }));
  group.add(merged(towerGeos.glass, glassMat, { cast: false, receive: false }));
  group.add(merged(roofs, vc({ roughness: 0.9 }), { cast: false, receive: false }));
  night.push({ mat: stoneMat, max: 1.0 }, { mat: glassMat, max: 1.0 });

  // Victorians: rows of pastel houses on the residential grid
  const houseCount = quality === 'low' ? 9000 : quality === 'medium' ? 18000 : 30000;
  const hTex = houseTex(), hLit = houseLitTex();
  const houses = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ map: hTex, emissiveMap: hLit, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85 }), houseCount);
  const roofGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 3, 1).rotateZ(Math.PI / 2).rotateY(Math.PI / 2);
  roofGeo.scale(1, 0.55, 1.15).translate(0, 0.12, 0);
  const roofsI = new THREE.InstancedMesh(roofGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), houseCount);
  const pastel = [0xb8e0d2, 0xf6e3a1, 0xf7c6c7, 0xbcd7f0, 0xd8c8f0, 0xf9d0a8, 0xf4efe2, 0xc8e6b0, 0xf2b8a0, 0xe8d8c0, 0xa8d0e0, 0xfff4d8];
  const roofCols = [0x8a5a4a, 0x6a6a72, 0x9a7a6a, 0x5a5a62, 0xb87a5a];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  let hi = 0;
  const treesPos = [];
  // nearest blocks first, so a lower house budget trims the far edge of town
  const blocks = [];
  for (const [x0, z0, x1, z1] of [[-6400, -1950, -450, 1500], [-500, -1650, 200, -1100]]) {
    for (let bx = x0; bx < x1; bx += 100) for (let bz = z0; bz < z1; bz += 100) blocks.push([bx, bz, Math.hypot(bx + 50, bz + 50)]);
  }
  blocks.sort((a, b) => a[2] - b[2]);
  outer: for (const [bx, bz, dist] of blocks) {
    {
      const cx = bx + 50, cz = bz + 50;
      const hh = terrain(cx, cz);
      if (hh < 2) continue;
      const park = (cx > -4900 && cx < -3400 && cz > -2100 && cz < -1000) || Math.hypot(cx + 2900, cz - 700) < 500 || r() < 0.06;
      if (park) { for (let k = 0; k < 10; k++) treesPos.push([bx + r() * 100, bz + r() * 100]); continue; }
      const density = dist > 4500 ? 0.35 : dist > 2500 ? 0.65 : 1;
      for (const side of [0, 1]) for (let k = 0; k < 10; k++) {
        if (r() > density) continue;
        if (hi >= houseCount) break outer;
        const along = 12 + k * 8;
        const x = bx + along, z = bz + (side ? 86 : 14);
        if (terrain(x, z) < 1.5 || distToPoly(x, z, SF) < 12) continue;
        const w = 7.4, d = r.range(14, 20), h = r.range(8, 13);
        p.set(x, groundY(x, z), z);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), side ? Math.PI : 0);
        s.set(w, h, d);
        m.compose(p, q, s); houses.setMatrixAt(hi, m);
        houses.setColorAt(hi, new THREE.Color(r.pick(pastel)));
        p.y += h; s.set(w, r.range(2.5, 4.5), d);
        m.compose(p, q, s); roofsI.setMatrixAt(hi, m);
        roofsI.setColorAt(hi, new THREE.Color(r.pick(roofCols)));
        hi++;
      }
      if (r() < 0.5) treesPos.push([bx + 50 + r.range(-20, 20), bz + 50 + r.range(-20, 20)]);
    }
  }
  houses.count = roofsI.count = hi;
  group.add(houses, roofsI);
  night.push({ mat: houses.material, max: 0.9 });

  // trees: parks, the Presidio, Embarcadero palms
  for (let i = 0; i < 1400; i++) treesPos.push([r.range(-4900, -3500), r.range(-2050, -1050)]);
  for (let i = 0; i < 300; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 850; treesPos.push([-1500 + Math.cos(a) * d, -5700 + Math.sin(a) * d]); }
  for (let i = 0; i < 40; i++) treesPos.push([-280 + r.range(-90, 90), -1360 + r.range(-90, 90)]);
  const trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0).translate(0, 1.2, 0), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), treesPos.length);
  treesPos.forEach(([x, z], i) => {
    const sc = r.range(5, 9);
    m.compose(p.set(x, groundY(x, z), z), q.identity(), s.set(sc, sc * r.range(0.9, 1.3), sc));
    trees.setMatrixAt(i, m);
    trees.setColorAt(i, new THREE.Color(r.pick([0x5a8a4a, 0x4a7a40, 0x6a9a52, 0x3e6a3a])));
  });
  group.add(trees);
  const palms = [];
  for (let i = 0; i < 40; i++) {
    const u = i / 40;
    const z = lerp(-150, -1300, u), x = lerp(760, 360, u) - 18;
    const gy = groundY(x - 10, z);
    palms.push(cyl(0.4, 0.6, 16, 0x8a6a4a, x, gy, z, 5));
    for (let k = 0; k < 6; k++) palms.push(place(tint(new THREE.ConeGeometry(0.6, 6, 3), 0x4a7a3a), x + Math.cos(k) * 2.5, gy + 15.5, z + Math.sin(k) * 2.5, Math.sin(k) * 1.2, 0, Math.cos(k) * 1.2));
  }
  group.add(merged(palms, vc({ roughness: 0.9 }), { cast: false, receive: false }));

  // piers along the Embarcadero
  const piers = [];
  for (let i = 0; i < 14; i++) {
    const u = (i + 0.5) / 14;
    const z = lerp(-200, -1350, u), x = lerp(780, 380, u) + 4;
    if (Math.abs(z + 950) < 90) continue;
    const len = r.range(160, 240);
    const g = new THREE.BoxGeometry(len, 10, 40);
    place(g, x + len / 2 - 10, SEA + 5, z, 0, -0.32 * (1 - u) - 0.1, 0);
    piers.push(tint(g, r.pick([0xe8dcc8, 0xd8ccb8, 0xc8bca8])));
    const roof = new THREE.BoxGeometry(len - 10, 2, 34); place(roof, x + len / 2 - 10, SEA + 11, z, 0, -0.32 * (1 - u) - 0.1, 0);
    piers.push(tint(roof, 0x8a9a9a));
  }
  group.add(merged(piers, vc({ roughness: 0.8 }), { cast: false, receive: false }));

  // landmarks
  const sf = salesforceTower(); sf.position.set(300, groundY(300, -500), -500); group.add(sf); night.push(...sf.userData.night.map((mat) => ({ mat, max: 1.1 })));
  const ta = transamerica(); ta.position.set(-200, groundY(-200, -1050), -1050); group.add(ta); night.push(...ta.userData.night.map((mat) => ({ mat, max: 2 })));
  const coit = coitTower(new THREE.Vector3(-280, groundY(-280, -1360), -1360)); group.add(coit); night.push(...coit.userData.night.map((mat) => ({ mat, max: 1.4 })));
  const fb = ferryBuilding(new THREE.Vector3(560, GROUND + 1, -950)); group.add(fb); night.push(...fb.userData.night.map((mat) => ({ mat, max: 1.4 })));

  // Palace of Fine Arts, out by the Marina
  const pfa = new THREE.Group();
  const salmon = new THREE.MeshStandardMaterial({ color: 0xe8b090, roughness: 0.8 });
  const rot = new THREE.Mesh(new THREE.CylinderGeometry(18, 20, 24, 8), salmon); rot.position.y = 12; pfa.add(rot);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(19, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc89070, roughness: 0.8 })); dome.position.y = 24; pfa.add(dome);
  pfa.position.set(-3700, groundY(-3700, -1850), -1850); group.add(pfa);

  // Alcatraz: cellhouse, lighthouse, water tower
  const alc = [];
  const ay = GROUND + terrain(-700, -3150);
  alc.push(box(110, 14, 34, 0xe8e0d0, -700, ay - 3, -3150), box(20, 30, 20, 0xe8e0d0, -660, ay - 2, -3130), cyl(2.5, 3.5, 26, 0xf4f0e8, -740, ay, -3140, 8), box(12, 6, 12, 0x7a6a5a, -640, ay + 14, -3110));
  group.add(merged(alc, vc({ roughness: 0.8 }), { cast: false, receive: false }));
  const beacon = new THREE.PointLight(0xfff2c8, 0, 600, 1.5); beacon.position.set(-740, ay + 28, -3140); group.add(beacon);

  // Sutro Tower on its hill
  const sutro = [];
  const sx = -3000, sz = -150, sgy = groundY(sx, sz);
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    for (let k = 0; k < 10; k++) sutro.push(box(3, 30, 3, k % 2 ? 0xf4f0e8 : 0xd8402e, sx + Math.cos(a) * (40 - k * 2.5), sgy + k * 30, sz + Math.sin(a) * (40 - k * 2.5)));
  }
  for (let k = 0; k < 4; k++) sutro.push(box(90 - k * 10, 3, 3, 0xd8402e, sx, sgy + 120 + k * 50, sz));
  group.add(merged(sutro, vc({ roughness: 0.7 }), { cast: false, receive: false }));

  // bridges
  const gg = suspensionSpan({ a: new THREE.Vector3(-4580, 0, -2300), b: new THREE.Vector3(-4580, 0, -3260), towerH: GROUND + 310, deckY: GROUND + 82, color: 0xc4432e, towerStyle: 'deco', cableR: 6 });
  group.add(gg); night.push(...gg.userData.night.map((mat) => ({ mat, max: 0.25 })));
  const ggDeckExtend = box(27, 6, 900, 0xc4432e, -4580, GROUND + 79, -3700); group.add(new THREE.Mesh(ggDeckExtend, vc()));
  const bbA = suspensionSpan({ a: new THREE.Vector3(1250, 0, -330), b: new THREE.Vector3(1900, 0, -480), towerH: GROUND + 160, deckY: GROUND + 60, color: 0xb8bcc0, towerStyle: 'x', cableR: 2.8 });
  const bbB = suspensionSpan({ a: new THREE.Vector3(2150, 0, -540), b: new THREE.Vector3(2650, 0, -655), towerH: GROUND + 160, deckY: GROUND + 60, color: 0xb8bcc0, towerStyle: 'x', cableR: 2.8 });
  group.add(bbA, bbB);
  night.push(...bbA.userData.night.map((mat) => ({ mat, max: 0.5 })), ...bbB.userData.night.map((mat) => ({ mat, max: 0.5 })));
  const bayLights = [bbA.userData.cableLights, bbB.userData.cableLights, gg.userData.cableLights];
  // approach from the city to the first tower
  const approach = new THREE.BoxGeometry(27, 6, 520);
  place(approach, 1000, GROUND + 57, -270, 0, Math.atan2(650, -150) , 0);
  group.add(new THREE.Mesh(tint(approach, 0xb8bcc0), vc()));
  // east span toward Oakland: a long low causeway
  const east = new THREE.BoxGeometry(30, 5, 2400);
  place(east, 4100, GROUND + 30, -950, 0, Math.atan2(2400, -600), 0);
  group.add(new THREE.Mesh(tint(east, 0xd8dcdc), vc()));

  // traffic
  const traffic = trafficOn([
    { a: new THREE.Vector3(800, 0, -220), b: new THREE.Vector3(2900, 0, -700), y: GROUND + 64, len: 2200, lanes: [-1.5, -0.5, 0.5, 1.5] },
    { a: new THREE.Vector3(-4580, 0, -2000), b: new THREE.Vector3(-4580, 0, -3600), y: GROUND + 86, len: 1600, lanes: [-1, 1] },
    { a: new THREE.Vector3(760, 0, -100), b: new THREE.Vector3(360, 0, -1400), len: 1360, lanes: [-1, 1] },
  ], quality === 'low' ? 90 : 220, r);
  traffic.body.scale.setScalar(1); group.add(traffic.body, traffic.lights);
  updaters.push((dt) => traffic.update(dt));

  // cable car climbing California St
  const cc = new THREE.Group();
  const ccBody = new THREE.Mesh(new THREE.BoxGeometry(5, 4, 12), new THREE.MeshStandardMaterial({ color: 0xb8332e, roughness: 0.5 }));
  const ccTrim = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.4, 12.2), new THREE.MeshStandardMaterial({ color: 0xf4e8c8 }));
  ccBody.position.y = 2; ccTrim.position.y = 3.6; cc.add(ccBody, ccTrim);
  cc.scale.setScalar(1.6);
  group.add(cc);
  updaters.push((dt, t) => {
    const u = (Math.sin(t * 0.03) + 1) / 2;
    const x = lerp(-1000, 100, u), z = -655;
    cc.position.set(x, groundY(x, z), z); cc.rotation.y = Math.PI / 2;
  });

  // boats
  const boats = [];
  for (let i = 0; i < (quality === 'low' ? 10 : 22); i++) {
    const b = sailboat(r);
    b.userData = { cx: r.range(-2600, 1400), cz: r.range(-3400, -1900), rad: r.range(80, 400), sp: r.range(0.01, 0.03) * (r() < 0.5 ? -1 : 1), ph: r() * 6 };
    b.scale.setScalar(2.2);
    group.add(b); boats.push(b);
  }
  const ferries = [ferryBoat(), ferryBoat()];
  ferries.forEach((f) => { f.scale.setScalar(1.6); group.add(f); night.push({ mat: f.userData.night[0], max: 1.2 }); });
  const ship = containerShip(r); group.add(ship);
  updaters.push((dt, t) => {
    for (const b of boats) {
      const d = b.userData; const a = d.ph + t * d.sp;
      b.position.set(d.cx + Math.cos(a) * d.rad, SEA + 0.5, d.cz + Math.sin(a) * d.rad);
      b.rotation.y = -a + (d.sp > 0 ? Math.PI : 0); b.rotation.z = Math.sin(t * 0.8 + d.ph) * 0.06 + 0.12;
    }
    const routes = [[new THREE.Vector3(700, 0, -1000), new THREE.Vector3(-2600, 0, -4600)], [new THREE.Vector3(700, 0, -900), new THREE.Vector3(4800, 0, -1500)]];
    ferries.forEach((f, i) => {
      const u = (Math.sin(t * 0.006 + i * 2) + 1) / 2;
      const [a, b] = routes[i];
      f.position.lerpVectors(a, b, u); f.position.y = SEA + 1;
      const dir = Math.cos(t * 0.006 + i * 2) > 0 ? 1 : -1;
      f.rotation.y = Math.atan2((b.x - a.x) * dir, (b.z - a.z) * dir);
    });
    const su = ((t * 0.0016) % 1);
    ship.position.set(lerp(3000, -6500, su), SEA + 2, lerp(-1500, -2800, su) + Math.sin(su * Math.PI) * -400);
    ship.rotation.y = Math.atan2(-9500, -1300) + Math.PI;
  });

  // gulls riding the updraft by the window
  const gulls = [];
  for (let i = 0; i < 6; i++) {
    const gl = gull();
    Object.assign(gl.userData, { rad: r.range(25, 90), y: r.range(-25, 20), sp: r.range(0.08, 0.16) * (r() < 0.5 ? 1 : -1), ph: r() * 6, cx: r.range(-40, 40), cz: r.range(-80, -40) });
    group.add(gl); gulls.push(gl);
  }
  updaters.push((dt, t) => {
    for (const gl of gulls) {
      const d = gl.userData; const a = d.ph + t * d.sp;
      gl.position.set(d.cx + Math.cos(a) * d.rad, d.y + Math.sin(t * 0.3 + d.ph) * 4, d.cz + Math.sin(a) * d.rad * 0.5);
      gl.rotation.y = -a + (d.sp > 0 ? Math.PI : 0);
      gl.rotation.z = (d.sp > 0 ? -1 : 1) * 0.3;
      const flap = Math.sin(t * 6 + d.ph) * (Math.sin(t * 0.5 + d.ph) > 0.3 ? 0.5 : 0.08);
      gl.userData.l.rotation.z = flap; gl.userData.r.rotation.z = -flap;
    }
  });

  // Karl the Fog, rolling in over the headlands and through the Gate
  const fogTex = radialSprite('rgba(255,255,255,0.85)', 'rgba(255,255,255,0)', 128);
  const fog = [];
  for (let i = 0; i < (quality === 'low' ? 30 : 60); i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: fogTex, transparent: true, depthWrite: false, opacity: r.range(0.35, 0.7), fog: true }));
    const under = i % 3 === 0;
    const x = under ? r.range(-5200, -4000) : r.range(-9000, -5000), z = under ? r.range(-3300, -2200) : r.range(-4600, -1400);
    sp.position.set(x, GROUND + (under ? r.range(10, 55) : r.range(30, 200)), z);
    const sc = under ? r.range(300, 600) : r.range(500, 1300); sp.scale.set(sc, sc * (under ? 0.18 : 0.35), 1);
    sp.userData = { x, v: r.range(4, 10) };
    group.add(sp); fog.push(sp);
  }
  for (let i = 0; i < 10; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: fogTex, transparent: true, depthWrite: false, opacity: r.range(0.25, 0.5) }));
    sp.position.set(r.range(-6000, 6000), r.range(600, 1400), r.range(-9000, -4000));
    const sc = r.range(1200, 2600); sp.scale.set(sc, sc * 0.3, 1);
    sp.userData = { x: sp.position.x, v: r.range(2, 5), cloud: true };
    group.add(sp); fog.push(sp);
  }
  updaters.push((dt) => {
    for (const f of fog) { f.position.x += f.userData.v * dt; if (f.position.x > (f.userData.cloud ? 7000 : -3800)) f.position.x = f.userData.cloud ? -7000 : -9000; }
  });

  return { night, bayLights, beacon, water, fog, traffic };
}

export function buildSF({ quality = 'high', phase = 'live' }) {
  const group = new THREE.Group();
  const updaters = [];
  const statics = [], glossies = [];
  const r = rng(415);
  const phaseId = phase === 'live' ? phaseForHour(new Date().getHours() + new Date().getMinutes() / 60) : phase;
  const P = PHASES[phaseId] || PHASES.golden;

  buildInterior(group, statics, glossies, updaters, r);
  group.add(merged(statics, vc({ roughness: 0.75 })));
  group.add(merged(glossies, vc({ roughness: 0.3, metalness: 0.2 })));

  const city = buildCity(group, updaters, quality, r);

  const sunDir = new THREE.Vector3(...P.sun).normalize();
  const sky = skyDome(20000, { top: P.top, mid: P.mid, bottom: P.bottom, sunDir, sunColor: P.sunColor, glow: phaseId === 'golden' || phaseId === 'dusk' ? 0.6 : 0.3, sunSize: P.moon ? 0.015 : 0.03 });
  group.add(sky);
  city.water.material.color.setHex(P.water);
  for (const { mat, max } of city.night) mat.emissiveIntensity = max * P.lights;
  for (const pts of city.bayLights) pts.material.opacity = Math.min(1, P.lights);
  city.beacon.intensity = P.lights > 0.5 ? 4e5 : 0;
  city.traffic.lights.material.opacity = clamp(P.lights, 0, 1);
  for (const f of city.fog) { if (P.moon) f.material.color.setHex(0x5a6a8a); else if (phaseId === 'golden' || phaseId === 'dusk') f.material.color.setHex(0xffd8c0); }
  if (P.moon) {
    // stars
    const sr = rng(9); const pts = [];
    for (let i = 0; i < 900; i++) { const v = new THREE.Vector3(sr() - 0.5, sr() * 0.9 + 0.05, sr() - 0.5).normalize().multiplyScalar(18000); pts.push(v); }
    const sg = new THREE.BufferGeometry().setFromPoints(pts);
    group.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, sizeAttenuation: false, fog: false })));
    updaters.push((dt, t) => { for (const p of city.bayLights) p.material.opacity = 0.75 + Math.sin(t * 2.1) * 0.25; });
  }

  const lights = new THREE.Group(); group.add(lights);
  const hemi = new THREE.HemisphereLight(P.hemi[0], P.hemi[1], P.hemi[2]); lights.add(hemi);
  const sun = new THREE.DirectionalLight(P.sunColor, P.sunI);
  sun.position.copy(sunDir).multiplyScalar(30); sun.target.position.set(0, 0, 0);
  sun.castShadow = quality !== 'low';
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 80 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  lights.add(sun, sun.target);
  const warm = new THREE.PointLight(0xffd8a8, 7 * P.room, 10, 1.5); warm.position.set(0, RH - 1.1, -0.4);
  warm.castShadow = quality === 'high'; warm.shadow.bias = -0.002;
  const warm2 = new THREE.PointLight(0xffd0a0, 4 * P.room, 9, 1.6); warm2.position.set(3.6, RH - 1.1, 0.6);
  const warm3 = new THREE.PointLight(0xffe0b8, 3 * P.room, 8, 1.6); warm3.position.set(0, RH - 1.1, 2.2);
  lights.add(warm, warm2, warm3);

  return {
    group,
    fog: new THREE.FogExp2(P.fog, P.fogD),
    background: P.mid,
    envIntensity: P.env,
    exposure: phaseId === 'night' ? 1.1 : 1.0,
    cup: 'latte',
    ambience: 'fancy',
    far: 30000,
    phase: phaseId,
    flavor: `You're in a fancy corner office about forty floors up in San Francisco, floor-to-ceiling windows looking out over the city and the bay: the Golden Gate Bridge ahead with the fog rolling under it and Marin behind, Coit Tower, Transamerica and Alcatraz to the right, Salesforce Tower right next door. It's ${phaseId === 'night' ? 'night and the city is lit up' : phaseId === 'golden' ? 'golden hour' : phaseId === 'dusk' ? 'dusk' : phaseId === 'dawn' ? 'early morning' : 'daytime'}. Oat-milk lattes, a sleeping corgi, cucumber water in the cooler.`,
    update(dt, t) { for (const u of updaters) u(dt, t); },
  };
}
