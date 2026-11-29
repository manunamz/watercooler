// A fancy corner office ~150 m up in SoMa, looking out north-west over the city:
// the Golden Gate ahead-left with Marin behind it, Coit Tower, Transamerica and
// Alcatraz ahead-right, Salesforce Tower right next door.
// Units are meters; the office floor is y = 0, the street is y = -ELEV.
// Built to read as a cozy diorama rather than a photo: pastel houses, warm light.

import * as THREE from 'three';
import { buildInterior, RH } from './sf/interior.js';
import { buildHouses, buildParks, buildStreetLife, buildChinatown, buildNorthBeach, buildLombard, buildPier39, buildMarina, buildAlcatraz, pierShed, reserved, inDistrictPark } from './sf/districts.js';
import { buildBlimp, buildPlane, buildFog, wake } from './sf/life.js';
import { CITY_YAW, toWorld, GROUND, SEA, SF, MARIN, EAST, ISLANDS, TREASURE, inPoly, terrain, distToPoly, groundY, n2 } from './sf/geo.js';
import { box, canvasTexture, clamp, cyl, lerp, merged, noise2, place, radialSprite, rng, skyDome, tint, vc } from '../util.js';

// --- time of day -------------------------------------------------------------
// Tuned for flat toon shading with no tone mapping: light adds up to roughly 1 on a lit face
// (sun + hemi + amb is about PI), so nothing clips to white and the shade band never goes black.
// amb/ambC stand in for the environment light the toon materials don't see.
const PHASES = {
  dawn: { env: 0.45, amb: 0.5, ambC: 0xffe4e0, top: 0x6a78b8, mid: 0xf6c4aa, bottom: 0x7a8a9a, sun: [0.95, 0.14, 0.2], sunColor: 0xffc49a, sunI: 1.5, hemi: [0xe6e8ff, 0x9a8070, 1.0], fog: 0xeec8bc, fogD: 0.0001, water: 0x7a9ab8, lights: 0.35, room: 0.7, cloud: 0xffd6d0 },
  day: { env: 0.6, amb: 0.45, ambC: 0xffffff, top: 0x5a9ae0, mid: 0xd4ecfa, bottom: 0x9ab0c0, sun: [0.35, 0.8, -0.45], sunColor: 0xfff1d6, sunI: 1.75, hemi: [0xfff5e6, 0xc9a27a, 1.2], fog: 0xd4e6f2, fogD: 0.00009, water: 0x4a9ac0, lights: 0, room: 0.55, cloud: 0xffffff },
  golden: { env: 0.5, amb: 0.45, ambC: 0xfff0e0, top: 0x5a78bc, mid: 0xf8cc96, bottom: 0x9a8a80, sun: [-0.44, 0.12, -0.9], sunColor: 0xffbc7a, sunI: 1.7, hemi: [0xffe8cc, 0x9a7a62, 1.05], fog: 0xf2d2b0, fogD: 0.0001, water: 0x6a8cb0, lights: 0.25, room: 0.75, cloud: 0xffe4c8 },
  dusk: { env: 0.3, amb: 0.45, ambC: 0xd8c8ff, top: 0x2e3468, mid: 0xec9a86, bottom: 0x4a3c58, sun: [-0.5, 0.04, -0.86], sunColor: 0xff9a64, sunI: 1.0, hemi: [0xc3b0ff, 0x5a3d4b, 0.95], fog: 0x9a7a90, fogD: 0.00011, water: 0x4a5a80, lights: 0.9, room: 1.0, cloud: 0xf0a8b4 },
  night: { env: 0.15, amb: 0.42, ambC: 0x8797cc, top: 0x0b1431, mid: 0x22305a, bottom: 0x0e1220, sun: [-0.3, 0.6, -0.7], sunColor: 0xa9bcff, sunI: 0.45, hemi: [0x4b5b90, 0x1d1b29, 0.7], fog: 0x1e2846, fogD: 0.00011, water: 0x1a2640, lights: 1.3, room: 1.15, moon: true, cloud: 0x4a5480 },
};

export function phaseForHour(h) {
  if (h >= 5.5 && h < 8) return 'dawn';
  if (h >= 8 && h < 16.5) return 'day';
  if (h >= 16.5 && h < 19) return 'golden';
  if (h >= 19 && h < 20.5) return 'dusk';
  return 'night';
}

// --- textures ----------------------------------------------------------------
// Building paints, after Agent Office's city: a wall color and a glass color, and how much of a
// bay (across) and a storey (up) the window takes. Glass towers are nearly all window.
const PAINTS = [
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
  { wall: '#5a4448', glass: '#8a7480', wide: 0.6, tall: 0.75, glassy: true }, // 555 California
];
const STONE = [0, 1, 2, 3, 4, 5, 6], GLASSY = [7, 8, 9], DARK = 10;

function facadeTex(p) {
  // one tile = 4 bays across x 4 storeys up (14 m square)
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = p.wall; g.fillRect(0, 0, w, h);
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

function litTex(seed, p) {
  const r = rng(seed);
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const ww = 64 * p.wide, wh = 64 * p.tall;
    for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) {
      if (r() < 0.5) continue;
      const k = r();
      g.fillStyle = k < 0.12 ? '#9ec9ff' : k < 0.55 ? '#ffd27a' : '#ffe6b0';
      g.fillRect(fx * 64 + (64 - ww) / 2, fy * 64 + 64 * 0.18, ww, wh);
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
const GOLD = new THREE.Color(0xdcc27c);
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
    const park = (x > -4900 && x < -3400 && z > -2100 && z < -1000) || inDistrictPark(x, z) || inPoly(x, z, MARIN) || Math.hypot(x + 1500, z + 5700) < 950 || (Math.hypot(x + 2900, z - 700) < 500);
    // streets only in town; everything else samples the plain middle of a block
    if (city && !park && h > 0) uv.setXY(i, x / 100, -z / 100); else uv.setXY(i, 0.5, 0.5);
    const marin = inPoly(x, z, MARIN);
    if (h < 0) c.setHex(0x6a9ab0);
    else if (h < 5 && !city) c.setHex(0xf2e2b8); // beaches
    else if (marin) {
      // summer-gold headlands with green in the folds
      const gold = clamp(0.35 + n2(x / 650, z / 650) * 0.8 + (h - 200) / 700, 0, 1);
      c.setHex(0x86b468).lerp(GOLD, gold).offsetHSL(0, 0, n2(x / 160, z / 160) * 0.05);
    } else if (park) c.setHex(0x86b468).offsetHSL(0, 0, n2(x / 200, z / 200) * 0.08 - 0.04);
    else if (city) c.setHex(0xf6eee2);
    else c.setHex(0xd8c890);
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
  const aviation = new THREE.MeshStandardMaterial({ color: 0x8a2a20, emissive: 0xff2a1a, emissiveIntensity: 0 });
  // deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 7, len + 400), mat);
  deck.position.copy(a).addScaledVector(dir, len / 2); deck.position.y = deckY;
  deck.rotation.y = Math.atan2(dir.x, dir.z);
  g.add(deck);
  const deckLamps = [];
  if (towerStyle === 'deco') {
    // a darker stiffening truss under the roadway, white-ish rails and lamp posts on top
    const truss = new THREE.Mesh(new THREE.BoxGeometry(deckW - 2, 8, len + 400), new THREE.MeshStandardMaterial({ color: new THREE.Color(color).offsetHSL(0, 0, -0.12), roughness: 0.7 }));
    truss.position.copy(deck.position); truss.position.y -= 7.5; truss.rotation.copy(deck.rotation); g.add(truss);
    const rails = [];
    for (const sd of [-1, 1]) {
      const rail = new THREE.BoxGeometry(1.2, 2.2, len + 400); place(rail, deck.position.x + side.x * sd * (deckW / 2 - 0.6), deckY + 4.6, deck.position.z + side.z * sd * (deckW / 2 - 0.6), 0, deck.rotation.y, 0); rails.push(tint(rail, color));
      for (let u = -0.2; u <= 1.2; u += 0.035) {
        const px = a.x + dir.x * u * len + side.x * sd * (deckW / 2 - 0.6), pz = a.z + dir.z * u * len + side.z * sd * (deckW / 2 - 0.6);
        rails.push(cyl(0.5, 0.5, 9, 0xe0e4e8, px, deckY + 3.5, pz, 5));
        deckLamps.push(new THREE.Vector3(px, deckY + 13, pz));
      }
    }
    g.add(merged(rails, vc({ roughness: 0.6 }), { cast: false, receive: false }));
  }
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
    if (towerStyle === 'deco') {
      // the stepped, recessed face of each leg: a darker groove up the middle and setbacks near the top
      for (const sd of [-1, 1]) {
        const groove = new THREE.Mesh(new THREE.BoxGeometry(11.2, legH * 0.9, 3), new THREE.MeshStandardMaterial({ color: new THREE.Color(color).offsetHSL(0, 0, -0.1), roughness: 0.7 }));
        groove.position.set(0, legH * 0.47, sd * (deckW / 2 + 1)); t.add(groove);
        for (const [fy, sw] of [[0.7, 1.2], [0.83, 1.1], [0.94, 1.0]]) { const st = new THREE.Mesh(new THREE.BoxGeometry(12 * sw, 1.8, 13 * sw), mat); st.position.set(0, legH * fy, sd * (deckW / 2 + 1)); t.add(st); }
        const red = new THREE.Mesh(new THREE.SphereGeometry(2.2, 8, 6), aviation); red.position.set(0, legH + 1.5, sd * (deckW / 2 + 1)); t.add(red);
      }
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
  if (deckLamps.length) {
    const dl = new THREE.Points(new THREE.BufferGeometry().setFromPoints(deckLamps), new THREE.PointsMaterial({ color: 0xffc070, size: 2.6, sizeAttenuation: false, transparent: true, opacity: 0 }));
    g.add(dl); g.userData.deckLamps = dl;
  }
  Object.assign(g.userData, { night: [cableMat], aviation, cableLights, dir, a, len, deckY, side, deckW });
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
  g.add(wake(26, 7));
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

// --- the city -----------------------------------------------------------------------
// The city is turned (CITY_YAW) so we look roughly north-west: the Golden Gate
// ahead-left with Marin behind it, Coit Tower, Transamerica and Alcatraz ahead-right.
export { CITY_YAW };

const GG_RED = 0xd24a30;
const GG_SCALE_Y = 1.5;

// Puffy cartoon clouds: clusters of squashed balls with flat bottoms, merged into one mesh.
function buildClouds(r, quality) {
  const geos = [];
  const n = quality === 'low' ? 10 : 18;
  for (let i = 0; i < n; i++) {
    // mostly out ahead (north, -z), a few behind
    const a = (r() < 0.8 ? r.range(-1.3, 1.3) : r.range(2, 4.3)), d = r.range(5500, 12000);
    const cx = Math.sin(a) * d, cz = -Math.cos(a) * d, cy = r.range(500, 1500);
    const sc = r.range(160, 340);
    const puffs = r.int(4, 7);
    for (let k = 0; k < puffs; k++) {
      const u = (k / (puffs - 1) - 0.5) * 2;
      const rad = sc * (1 - Math.abs(u) * 0.45) * r.range(0.75, 1.05);
      const g = new THREE.SphereGeometry(rad, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.62);
      place(g, cx + u * sc * 1.6 * Math.cos(a), cy + r.range(-0.1, 0.2) * sc, cz + u * sc * 1.6 * Math.sin(a), 0, r() * 6, 0, 1, 0.62, 1);
      geos.push(g);
    }
    // a flat base under it
    const base = new THREE.CylinderGeometry(sc * 1.9, sc * 1.6, sc * 0.15, 14);
    place(base, cx, cy - sc * 0.05, cz, 0, -a, 0, 1, 1, 0.55);
    geos.push(base);
  }
  return merged(geos, vc({ roughness: 1, fog: false }), { cast: false, receive: false });
}

function buildCity(parent, updaters, quality, r) {
  const night = [];
  const group = new THREE.Group();
  group.rotation.y = CITY_YAW;
  parent.add(group);
  const terrainMesh = buildTerrain(quality);
  group.add(terrainMesh);
  night.push({ mat: terrainMesh.material, max: 0.9 });

  // flat toon water with little white wave dashes drifting across it
  const waves = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#dbe6ee'; g.fillRect(0, 0, w, h);
    const wr = rng(77);
    for (let i = 0; i < 26; i++) {
      const x = wr() * w, y = wr() * h, l = wr.range(14, 34);
      g.fillStyle = '#ffffff'; g.fillRect(x, y, l, 3);
      if (x + l > w) g.fillRect(x - w, y, l, 3);
    }
  }, { repeat: [90, 90] });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x3f86a8, map: waves, roughness: 0.5 });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), waterMat);
  water.rotation.x = -Math.PI / 2; water.position.y = SEA;
  group.add(water);
  updaters.push((dt, t) => { waterMat.map.offset.set(t * 0.002, t * 0.0012); });

  // towers (FiDi + SoMa + a few in Oakland)
  const towerGeos = PAINTS.map(() => []);
  const roofs = [];
  const landmarks = [[300, -500, 70], [-200, -1050, 60], [-150, -760, 45], [520, -950, 140], [0, 0, 140]];
  const occupied = (x, z) => landmarks.some(([lx, lz, lr]) => Math.hypot(x - lx, z - lz) < lr);
  const roofCol = [0xe8e0d4, 0xd8d2c8, 0xcfd6dc, 0xe4d8c4];
  const addTower = (x, z, w, d, h, paint) => {
    const gy = groundY(x, z);
    const geo = new THREE.BoxGeometry(w, h, d);
    const uv = geo.attributes.uv, nrm = geo.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      const nx = nrm.getX(i), ny = nrm.getY(i);
      if (Math.abs(ny) > 0.5) { uv.setXY(i, 0.01, 0.99); continue; }
      const along = Math.abs(nx) > 0.5 ? d : w;
      // start each building at a random bay so the lit windows differ
      uv.setXY(i, uv.getX(i) * along / 14 + ((x * 7.3) % 1), uv.getY(i) * h / 14 + ((z * 3.1) % 1));
    }
    place(geo, x, gy + h / 2, z);
    tint(geo, 0xffffff, 0.08, r);
    towerGeos[paint].push(geo);
    // a roof slab, a parapet, rooftop clutter (plant rooms, water tanks, roof gardens)
    const top = gy + h;
    const glassy = PAINTS[paint].glassy;
    roofs.push(box(w - 0.4, 0.4, d - 0.4, glassy ? 0x8aa0b0 : r.pick(roofCol), x, top, z));
    if (w > 18) {
      const pc = new THREE.Color(PAINTS[paint].wall).offsetHSL(0, 0, -0.06).getHex();
      roofs.push(box(w + 0.6, 1.4, 0.8, pc, x, top, z - d / 2), box(w + 0.6, 1.4, 0.8, pc, x, top, z + d / 2), box(0.8, 1.4, d, pc, x - w / 2, top, z), box(0.8, 1.4, d, pc, x + w / 2, top, z));
      roofs.push(box(w * 0.4, 3.5, d * 0.3, 0xc8c2b8, x + w * 0.15, top, z - d * 0.1));
      if (r() < 0.5) roofs.push(cyl(2.4, 2.4, 4, 0x9a7a5a, x - w * 0.28, top + 1.5, z + d * 0.28, 10), cyl(2.6, 0.3, 1.2, 0x7a5a42, x - w * 0.28, top + 5.5, z + d * 0.28, 10));
      if (r() < 0.3) roofs.push(box(w * 0.6, 0.6, d * 0.45, 0x7fb86a, x - w * 0.12, top, z + d * 0.18));
      if (h > 70 && r() < 0.35) roofs.push(box(w * 0.5, 6, d * 0.5, new THREE.Color(PAINTS[paint].wall).offsetHSL(0, 0, -0.1).getHex(), x, top, z));
    }
  };
  for (let bx = -500; bx <= 700; bx += 100) for (let bz = -1150; bz <= 1400; bz += 100) {
    for (let lx = 0; lx < 2; lx++) for (let lz = 0; lz < 2; lz++) {
      const x = bx + 25 + lx * 50 + r.range(-4, 4), z = bz + 25 + lz * 50 + r.range(-4, 4);
      if (terrain(x, z) < 1 || distToPoly(x, z, SF) < 30 || occupied(x, z) || reserved(x, z, 6)) continue;
      if (z > -60 && Math.abs(x) < 160) continue; // keep the foreground open under the window
      const d = Math.hypot(x - 150, z + 550);
      const core = Math.exp(-(d * d) / (520 * 520));
      let h = 18 + core * r.range(80, 190) + r.range(0, 30);
      if (z > -250 && Math.abs(x) < 300) h = Math.min(h, 110);
      // north-west of us (Union Square, Nob Hill) stays mid-rise so the window looks out over it;
      // south of Market it's low warehouses and lofts
      const [wx, wz] = toWorld(x, z);
      const mid = (wx < 160 || wx < -0.75 * wz) && z <= 400;
      if (mid) h = Math.min(h, terrain(x, z) > 30 ? r.range(14, 30) : r.range(24, 48));
      if (z > 400) h = r.range(10, 26);
      const paint = !mid && z <= 400 && core > 0.35 && r() < 0.5 ? r.pick(GLASSY) : r.pick(STONE);
      const w = r.range(26, 44), dd = r.range(26, 44);
      if (h > 120 && r() < 0.5) {
        // setback tower
        addTower(x, z, w, dd, h * 0.4, r.pick(STONE));
        addTower(x, z, w * 0.72, dd * 0.72, h, paint);
      } else addTower(x, z, w, dd, h, paint);
    }
  }
  // 555 California: dark, tall
  addTower(-150, -760, 40, 40, 237, DARK);
  // Oakland skyline, far right
  for (let i = 0; i < 40; i++) {
    const x = r.range(5600, 6800), z = r.range(-1000, 300);
    addTower(x, z, r.range(20, 40), r.range(20, 40), r.range(20, 120), r() < 0.4 ? r.pick(GLASSY) : r.pick(STONE));
  }
  const litStone = litTex(3, PAINTS[0]), litGlass = litTex(4, PAINTS[7]);
  PAINTS.forEach((p, i) => {
    if (!towerGeos[i].length) return;
    const map = facadeTex(p); map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const lit = p.glassy ? litGlass : litStone; lit.wrapS = lit.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map, emissiveMap: lit, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.75 });
    group.add(merged(towerGeos[i], mat, { cast: false, receive: false }));
    night.push({ mat, max: 1.0 });
  });
  group.add(merged(roofs, vc({ roughness: 0.9 }), { cast: false, receive: false }));

  // the neighborhoods: Victorians, Chinatown, North Beach, Lombard, Pier 39, the Marina, street life
  const treesPos = [];
  const ctx = { group, updaters, night, quality, r, houseTex, houseLitTex, treesPos };
  const lots = buildHouses(ctx);
  buildParks(ctx);
  buildChinatown(ctx);
  buildNorthBeach(ctx);
  buildLombard(ctx);
  buildPier39(ctx);
  buildMarina(ctx);
  buildStreetLife(ctx, lots);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();

  // trees: parks, the Presidio, Embarcadero palms
  for (let i = 0; i < 1400; i++) treesPos.push([r.range(-4900, -3500), r.range(-2050, -1050)]);
  for (let i = 0; i < 300; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 850; treesPos.push([-1500 + Math.cos(a) * d, -5700 + Math.sin(a) * d]); }
  for (let i = 0; i < 40; i++) treesPos.push([-280 + r.range(-90, 90), -1360 + r.range(-90, 90)]);
  const trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0).translate(0, 1.2, 0), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), treesPos.length);
  treesPos.forEach(([x, z], i) => {
    const sc = r.range(5, 9);
    m.compose(p.set(x, groundY(x, z), z), q.identity(), s.set(sc, sc * r.range(0.9, 1.3), sc));
    trees.setMatrixAt(i, m);
    trees.setColorAt(i, new THREE.Color(r.pick([0x5fa052, 0x4f8f45, 0x6fae5a, 0x86b968, 0x3f8f45])));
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
    const ry = -0.32 * (1 - u) - 0.1;
    const g = new THREE.BoxGeometry(len, 6, 40);
    place(g, x + len / 2 - 10, SEA + 3, z, 0, ry, 0);
    piers.push(tint(g, 0xb8a890));
    pierShed(piers, x + len / 2 - 10 - (len / 2 - 4) * Math.cos(ry), z + (len / 2 - 4) * Math.sin(ry), len, ry, r);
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

  // Alcatraz: cellhouse, lighthouse and its sweeping beam, water tower
  const alcatraz = buildAlcatraz(ctx);
  const ay = GROUND + terrain(-700, -3150);
  const beacon = new THREE.PointLight(0xfff2c8, 0, 600, 1.5); beacon.position.set(-760, ay + 28, -3144); group.add(beacon);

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
  // The Golden Gate is the picture in the window, so it's drawn bigger than life: half again as
  // tall and wide (not longer, so its towers still stand just off the two shores).
  const GG = { x: -4580, z: -2780, sy: GG_SCALE_Y, sx: 1.45 };
  const ggHolder = new THREE.Group();
  ggHolder.position.set(GG.x, SEA, GG.z); ggHolder.scale.set(GG.sx, GG.sy, 1);
  group.add(ggHolder);
  const ggLocal = new THREE.Group(); ggLocal.position.set(-GG.x, -SEA, -GG.z); ggHolder.add(ggLocal);
  const gg = suspensionSpan({ a: new THREE.Vector3(-4580, 0, -2300), b: new THREE.Vector3(-4580, 0, -3260), towerH: GROUND + 310, deckY: GROUND + 82, color: GG_RED, towerStyle: 'deco', cableR: 5 });
  ggLocal.add(gg); night.push(...gg.userData.night.map((mat) => ({ mat, max: 0.25 })));
  const ggDeckExtend = box(27, 6, 900, GG_RED, -4580, GROUND + 79, -3700); ggLocal.add(new THREE.Mesh(ggDeckExtend, vc()));
  // the approach viaduct on the city side, stepping down to the Presidio
  for (let i = 0; i < 5; i++) ggLocal.add(new THREE.Mesh(box(10, GROUND + 79 - SEA, 10, 0xb8402c, -4580, SEA, -2210 + i * 55), vc()));
  const bbA = suspensionSpan({ a: new THREE.Vector3(1250, 0, -330), b: new THREE.Vector3(1900, 0, -480), towerH: GROUND + 160, deckY: GROUND + 60, color: 0xb8bcc0, towerStyle: 'x', cableR: 2.8 });
  const bbB = suspensionSpan({ a: new THREE.Vector3(2150, 0, -540), b: new THREE.Vector3(2650, 0, -655), towerH: GROUND + 160, deckY: GROUND + 60, color: 0xb8bcc0, towerStyle: 'x', cableR: 2.8 });
  group.add(bbA, bbB);
  night.push(...bbA.userData.night.map((mat) => ({ mat, max: 0.5 })), ...bbB.userData.night.map((mat) => ({ mat, max: 0.5 })));
  const bayLights = [bbA.userData.cableLights, bbB.userData.cableLights, gg.userData.cableLights, gg.userData.deckLamps];
  night.push({ mat: gg.userData.aviation, max: 2.2 });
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
    { a: new THREE.Vector3(-4580, 0, -2000), b: new THREE.Vector3(-4580, 0, -3600), y: SEA + (GROUND + 86 - SEA) * GG_SCALE_Y - 4, len: 1600, lanes: [-1, 1] },
    { a: new THREE.Vector3(760, 0, -100), b: new THREE.Vector3(360, 0, -1400), len: 1360, lanes: [-1, 1] },
  ], quality === 'low' ? 90 : 220, r);
  traffic.body.scale.setScalar(1); group.add(traffic.body, traffic.lights);
  updaters.push((dt) => traffic.update(dt));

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

  // Karl the Fog, the blimp, a plane
  const fogBanks = buildFog(ctx, quality);
  const fog = fogBanks.sprites;
  const blimp = buildBlimp(ctx);
  const plane = buildPlane(ctx);

  return { night, bayLights, beacon, water, fog, fogMat: fogBanks.mat, traffic, alcatraz, blimp, plane };
}

export function buildSF({ quality = 'high', phase = 'live' }) {
  const group = new THREE.Group();
  const updaters = [];
  const statics = [], glossies = [];
  const r = rng(415);
  const phaseId = phase === 'live' ? phaseForHour(new Date().getHours() + new Date().getMinutes() / 60) : phase;
  const P = PHASES[phaseId] || PHASES.golden;

  const room = buildInterior(group, statics, glossies, updaters, r, { quality });
  group.add(merged(statics, vc({ roughness: 0.75 })));
  group.add(merged(glossies, vc({ roughness: 0.3, metalness: 0.2 })));

  const city = buildCity(group, updaters, quality, r);

  const sunDir = new THREE.Vector3(...P.sun).normalize();
  const sky = skyDome(20000, { top: P.top, mid: P.mid, bottom: P.bottom, sunDir, sunColor: P.sunColor, glow: phaseId === 'golden' || phaseId === 'dusk' ? 0.6 : 0.3, sunSize: P.moon ? 0.015 : 0.03 });
  group.add(sky);
  const clouds = buildClouds(r, quality);
  clouds.material.color.setHex(P.cloud);
  clouds.material.emissive = new THREE.Color(P.cloud); clouds.material.emissiveIntensity = P.moon ? 0.15 : 0.3;
  clouds.userData.noOutline = true;
  group.add(clouds);
  updaters.push((dt, t) => { clouds.rotation.y = t * 0.0012; });
  city.water.material.color.setHex(P.water);
  for (const { mat, max } of city.night) mat.emissiveIntensity = max * P.lights;
  for (const pts of city.bayLights) pts.material.opacity = Math.min(1, P.lights);
  city.beacon.intensity = P.lights > 0.5 ? 4e5 : 0;
  city.traffic.lights.material.opacity = clamp(P.lights, 0, 1);
  const fogTint = P.moon ? 0x6a7aa0 : phaseId === 'golden' || phaseId === 'dawn' ? 0xffe2cc : phaseId === 'dusk' ? 0xf0c0c8 : 0xffffff;
  for (const f of city.fog) f.material.color.setHex(fogTint);
  city.fogMat.color.setHex(fogTint); city.fogMat.emissive = new THREE.Color(fogTint); city.fogMat.emissiveIntensity = P.moon ? 0.12 : 0.25;
  // contrails only show against a bright sky; the blimp glows softly from its own floodlights at night
  city.plane.trailMat.opacity = P.moon ? 0 : phaseId === 'dusk' ? 0.12 : 0.35;
  city.blimp.envMat.emissiveIntensity = P.moon ? 0.22 : phaseId === 'dusk' ? 0.1 : 0;
  city.alcatraz.beamMat.opacity = P.moon ? 0.35 : 0;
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
  // toon materials ignore the environment map, so its share of the light comes in flat
  lights.add(new THREE.AmbientLight(P.ambC, P.amb));
  const sun = new THREE.DirectionalLight(P.sunColor, P.sunI);
  sun.position.copy(sunDir).multiplyScalar(30); sun.target.position.set(0, 0, 0);
  sun.castShadow = quality !== 'low';
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 80 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  lights.add(sun, sun.target);
  const warm = new THREE.PointLight(0xffd8a8, 7 * P.room, 10, 1.5); warm.position.set(0, RH - 1.1, -0.4);
  warm.castShadow = quality === 'high'; warm.shadow.bias = -0.002;
  const warm2 = new THREE.PointLight(0xffd0a0, 4 * P.room, 7, 1.6); warm2.position.set(3.9, RH - 1.2, -2.0);
  const warm3 = new THREE.PointLight(0xffe0b8, 3.5 * P.room, 7, 1.6); warm3.position.set(-1.2, RH - 1.1, 2.8);
  const warm4 = new THREE.PointLight(0xffc890, 2.5 * P.room, 5, 1.6); warm4.position.set(-4.9, 1.6, 2.6);
  lights.add(warm, warm2, warm3, warm4);
  room.glowMat.emissiveIntensity = 0.7 + P.room * 0.5;
  room.fairyMat.emissiveIntensity = 0.5 + P.room * 0.8;
  // the glass glints read as glass by day; by night they just catch the lamps
  room.glint.opacity = P.moon ? 0.04 : phaseId === 'dusk' ? 0.06 : 0.1;

  return {
    group,
    // props that open a page when clicked
    links: room.bonsai ? [room.bonsai] : [],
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
