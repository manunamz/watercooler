// The neighborhoods of the procedural San Francisco, in the cozy toon idiom: Victorians with bay
// windows and cornices, Chinatown's pagoda roofs and lanterns, North Beach's twin-spired church on
// Washington Square, crooked Lombard Street, Pier 39 and its sea lions, the Marina's yacht harbor,
// the Painted Ladies on Alamo Square, and street life (trees, parked cars, cable cars on their tracks).
// Everything here is in city space (see geo.js) and merged or instanced.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box, canvasTexture, cyl, lerp, merged, place, tint, vc } from '../../util.js';
import { GROUND, SEA, SF, terrain, distToPoly, groundY, inView } from './geo.js';
import { rb, rbc, beam, bakeAO, instanced } from './kit.js';

// Places the city keeps clear for a district of its own (no generic houses or towers).
export const RESERVED = [
  { id: 'chinatown', x0: -660, x1: -420, z0: -1100, z1: -745 },
  { id: 'washsq', x0: -720, x1: -585, z0: -1480, z1: -1295, park: [-700, -600, -1400, -1300] },
  { id: 'lombard', x0: -1215, x1: -1085, z0: -1424, z1: -1376 },
  { id: 'alamo', x0: -2720, x1: -2380, z0: 80, z1: 320, park: [-2700, -2500, 100, 300] },
  { id: 'marina', x0: -3550, x1: -2950, z0: -1960, z1: -1860, park: [-3500, -2980, -1940, -1870] },
];
export const reserved = (x, z, pad = 0) => RESERVED.some((q) => x > q.x0 - pad && x < q.x1 + pad && z > q.z0 - pad && z < q.z1 + pad);
export const inDistrictPark = (x, z) => RESERVED.some((q) => q.park && x > q.park[0] && x < q.park[1] && z > q.park[2] && z < q.park[3]);

const PASTEL = [0xb8e0d2, 0xf6e3a1, 0xf7c6c7, 0xbcd7f0, 0xd8c8f0, 0xf9d0a8, 0xf4efe2, 0xc8e6b0, 0xf2b8a0, 0xe8d8c0, 0xa8d0e0, 0xfff4d8];
const TRIMS = [0xfff8ee, 0xfff8ee, 0xfff8ee, 0xf4efe2, 0xe8d4b0, 0x5f7f9c, 0x3d405b];
const ROOFS = [0x8a5a4a, 0x6a6a72, 0x9a7a6a, 0x5a5a62, 0xb87a5a];
const LADIES = [0xf2c1b0, 0xa8d0c8, 0xf6e3a1, 0xc8b8e0, 0xf7c6c7, 0xb8e0d2, 0xfde8c8];

// Pieces that need uv + color to merge with mergeGeometries.
function std(geo, color = 0xffffff) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.attributes.color) tint(g, color);
  return g;
}
const mg = (list) => mergeGeometries(list.map((g) => std(g)), false);
// a unit-space box from (x0,y0,z0) to (x1,y1,z1), uvs 0..1 per face
const ubox = (x0, y0, z0, x1, y1, z1, color = 0xffffff) => tint(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color);

// --- Victorians ------------------------------------------------------------------------------
// A house template is unit-sized (x -0.5..0.5, y 0..1, z -0.5..0.5) with its front to -z, scaled per
// instance to its lot. Near houses get bay windows, a cornice, a stoop and maybe a shop awning.
function houseTemplates() {
  const body = mg([ubox(-0.5, 0, -0.5, 0.5, 1, 0.5), ubox(-0.36, 0.3, -0.58, 0.14, 0.9, -0.5), ubox(0.25, 0.12, -0.52, 0.37, 0.34, -0.5, 0x4a3a3a)]);
  bakeAO(body, 0, 0.6, 0.78);
  const trim = mg([
    ubox(-0.54, 0.95, -0.54, 0.54, 1.02, 0.52), // cornice
    ubox(-0.39, 0.9, -0.61, 0.17, 0.95, -0.5), // bay cap
    ubox(-0.39, 0.26, -0.61, 0.17, 0.3, -0.5), // bay sill
    ubox(-0.52, 0, -0.53, -0.47, 0.95, -0.49), ubox(0.47, 0, -0.53, 0.52, 0.95, -0.49), // corner boards
    ubox(0.2, 0, -0.62, 0.42, 0.06, -0.5), ubox(0.22, 0.06, -0.57, 0.4, 0.12, -0.5), // stoop
    ubox(0.2, 0.36, -0.53, 0.42, 0.4, -0.5), // door hood
  ]);
  const roofG = new THREE.CylinderGeometry(0.5, 0.5, 1, 3, 1).rotateZ(Math.PI / 2).rotateY(Math.PI / 2);
  roofG.scale(1.04, 0.55, 1.1).translate(0, 0.12, 0);
  const gable = mg([roofG]);
  const flat = mg([ubox(-0.46, 0, -0.42, 0.46, 0.04, 0.44, 0xb8b0a8), ubox(-0.2, 0.04, 0.05, 0.05, 1.2, 0.3, 0x9a9088)]);
  const awning = mg([place(tint(new THREE.BoxGeometry(0.9, 0.04, 0.16), 0xffffff), 0, 0.3, -0.58, -0.45, 0, 0), ubox(-0.45, 0.31, -0.515, 0.45, 0.36, -0.5, 0xfff8ee)]);
  return { body, trim, gable, flat, awning };
}

/**
 * The residential grid. Fills `treesPos` with park and yard trees, and returns the house lots it
 * built, nearest first, so street life can line the same streets.
 */
export function buildHouses(ctx) {
  const { group, night, quality, r, houseTex, houseLitTex, treesPos } = ctx;
  const cap = quality === 'low' ? 9000 : quality === 'medium' ? 18000 : 30000;
  const nearCap = quality === 'low' ? 700 : quality === 'medium' ? 2200 : 3600;
  const T = houseTemplates();
  const hTex = houseTex(), hLit = houseLitTex();
  const bodyMat = new THREE.MeshStandardMaterial({ map: hTex, emissiveMap: hLit, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85, vertexColors: true });
  const farBody = std(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)); bakeAO(farBody, 0, 0.6, 0.8);
  const near = { body: [], trim: [], gable: [], flat: [], awning: [] }, far = { body: [], roof: [] };
  const lots = [];

  const blocks = [];
  for (const [x0, z0, x1, z1] of [[-6400, -1950, -450, 1500], [-500, -1650, 200, -1100]]) {
    for (let bx = x0; bx < x1; bx += 100) for (let bz = z0; bz < z1; bz += 100) blocks.push([bx, bz, Math.hypot(bx + 50, bz + 50) * (inView(bx + 50, bz + 50) ? 1 : 2.2)]);
  }
  blocks.sort((a, b) => a[2] - b[2]);
  let n = 0;
  outer: for (const [bx, bz, dist] of blocks) {
    const cx = bx + 50, cz = bz + 50;
    if (terrain(cx, cz) < 2) continue;
    const park = (cx > -4900 && cx < -3400 && cz > -2100 && cz < -1000) || Math.hypot(cx + 2900, cz - 700) < 500 || inDistrictPark(cx, cz) || r() < 0.05;
    if (park) { for (let k = 0; k < 10; k++) treesPos.push([bx + r() * 100, bz + r() * 100]); continue; }
    const density = dist > 4500 ? 0.35 : dist > 2500 ? 0.65 : 1;
    const shops = r() < 0.3; // a commercial street: awnings on the ground floors
    for (const side of [0, 1]) for (let k = 0; k < 10; k++) {
      if (r() > density) continue;
      if (n >= cap) break outer;
      const x = bx + 12 + k * 8, z = bz + (side ? 86 : 14);
      if (terrain(x, z) < 1.5 || distToPoly(x, z, SF) < 12 || reserved(x, z, 10)) continue;
      const w = 7.4, d = r.range(14, 20), h = r.range(8, 13);
      const gy = groundY(x, z), ry = side ? Math.PI : 0;
      const col = r.pick(PASTEL);
      const isNear = near.body.length < nearCap && dist < 2600;
      if (isNear) {
        near.body.push([x, gy, z, ry, w, h, d, col]);
        near.trim.push([x, gy, z, ry, w, h, d, r.pick(TRIMS)]);
        if (r() < 0.55) near.gable.push([x, gy + h, z, ry, w, r.range(2.8, 4.5), d, r.pick(ROOFS)]);
        else { near.flat.push([x, gy + h, z, ry, w, 1, d, r.pick(ROOFS)]); }
        if (shops && r() < 0.7) near.awning.push([x, gy, z, ry, w, h, d, r.pick([0xef476f, 0x2a9d8f, 0xffd166, 0x457b9d, 0xff8a5b])]);
        lots.push([x, z, side]);
      } else {
        far.body.push([x, gy, z, ry, w, h, d, col]);
        far.roof.push([x, gy + h, z, ry, w, r.range(2.5, 4.5), d, r.pick(ROOFS)]);
      }
      n++;
    }
    if (r() < 0.5) treesPos.push([bx + 50 + r.range(-20, 20), bz + 50 + r.range(-20, 20)]);
  }

  // the Painted Ladies, facing Alamo Square across Steiner St
  for (let i = 0; i < 7; i++) {
    const x = -2488, z = 128 + i * 9.2, gy = groundY(x, z);
    near.body.push([x, gy, z, Math.PI / 2, 8.6, 13, 18, LADIES[i]]);
    near.trim.push([x, gy, z, Math.PI / 2, 8.6, 13, 18, 0xfff8ee]);
    near.gable.push([x, gy + 13, z, Math.PI / 2, 8.6, 6, 18, [0x5a5a62, 0x8a5a4a][i % 2]]);
  }

  const roofMat = new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true });
  const trimMat = new THREE.MeshStandardMaterial({ roughness: 0.8, vertexColors: true });
  const nearBody = instanced(T.body, bodyMat, near.body);
  const farBodyM = instanced(farBody, bodyMat, far.body);
  const farRoof = std(new THREE.CylinderGeometry(0.5, 0.5, 1, 3, 1).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).scale(1, 0.55, 1.15).translate(0, 0.12, 0));
  group.add(nearBody, farBodyM, instanced(T.trim, trimMat, near.trim), instanced(T.gable, roofMat, near.gable), instanced(T.flat, roofMat, near.flat), instanced(farRoof, roofMat, far.roof));
  if (near.awning.length) group.add(instanced(T.awning, trimMat, near.awning));
  night.push({ mat: bodyMat, max: 0.9 });
  return lots;
}

// --- street life: trees, parked cars, cable cars -----------------------------------------------
export function buildStreetLife(ctx, lots) {
  const { group, updaters, quality, r } = ctx;
  // street trees and parked cars along the near, visible streets (residential and downtown)
  const trees = [], cars = [];
  const treeCap = quality === 'low' ? 600 : quality === 'medium' ? 1800 : 2600, carCap = quality === 'low' ? 700 : quality === 'medium' ? 2400 : 3200;
  const segs = [];
  for (let bx = -2600; bx <= 700; bx += 100) for (let bz = -1700; bz <= 600; bz += 100) {
    const d = Math.hypot(bx + 50, bz + 50);
    if (d > 2600 || !inView(bx + 50, bz + 50)) continue;
    segs.push([bx, bz, d]);
  }
  segs.sort((a, b) => a[2] - b[2]);
  const carCols = [0xe8e4dc, 0x3d405b, 0xe63946, 0x8a9aa8, 0x457b9d, 0xffd166, 0x7fb59a, 0xc8b89a, 0xf4a261, 0xbde0fe];
  for (const [bx, bz] of segs) {
    // the street along z = bz (east-west), and the one along x = bx (north-south)
    for (const along of ['x', 'z']) {
      for (let t = 9; t < 91; t += 6.5) {
        for (const s of [-1, 1]) {
          const x = along === 'x' ? bx + t : bx + s * 4.3, z = along === 'x' ? bz + s * 4.3 : bz + t;
          const h = terrain(x, z);
          if (h < 1.5 || distToPoly(x, z, SF) < 14 || reserved(x, z, 4)) continue;
          if (cars.length < carCap && r() < 0.42) cars.push([x, groundY(x, z), z, (along === 'x' ? Math.PI / 2 : 0) + (r() < 0.5 ? Math.PI : 0), 1, 1, 1, r.pick(carCols)]);
          if (trees.length < treeCap && r() < (along === 'x' ? 0.22 : 0.12)) {
            const tx = along === 'x' ? x : bx + s * 7.2, tz = along === 'x' ? bz + s * 7.2 : z;
            trees.push([tx, groundY(tx, tz), tz]);
          }
        }
      }
    }
  }
  void lots;
  const carGeo = mg([
    ubox(-0.95, 0.35, -2.15, 0.95, 1.15, 2.15),
    ubox(-0.85, 1.15, -1.2, 0.85, 1.8, 1.0, 0xa8c0d8),
    ubox(-0.98, 0.15, -1.6, 0.98, 0.55, -0.9, 0x2b2d42), ubox(-0.98, 0.15, 0.9, 0.98, 0.55, 1.6, 0x2b2d42),
  ]);
  group.add(instanced(carGeo, vc({ roughness: 0.5 }), cars));
  // round street trees on little trunks
  const crown = std(new THREE.IcosahedronGeometry(2.6, 1).scale(1, 0.9, 1).translate(0, 5.6, 0));
  const trunk = std(new THREE.CylinderGeometry(0.25, 0.35, 4, 5).translate(0, 2, 0), 0x8a5a3b);
  const treeGeo = mergeGeometries([trunk, crown.clone()], false);
  // color the crown via vertex colors (trunk stays brown)
  const tc = treeGeo.attributes.color, tp = treeGeo.attributes.position;
  for (let i = 0; i < tc.count; i++) if (tp.getY(i) > 3.5) tc.setXYZ(i, 1, 1, 1);
  group.add(instanced(treeGeo, vc({ roughness: 1, flatShading: true }), trees.map(([x, y, z]) => [x, y, z, r() * 6, r.range(0.8, 1.25), r.range(0.85, 1.2), r.range(0.8, 1.25), r.pick([0x6fae5a, 0x5fa052, 0x86b968, 0x7aa85a, 0xa8c46a])])));

  buildCableCars(ctx);
}

function trackRibbon(points, width, color, lift = 0.2) {
  const pos = [], idx = [];
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i];
    const [nx, nz] = points[Math.min(points.length - 1, i + 1)], [px, pz] = points[Math.max(0, i - 1)];
    let dx = nx - px, dz = nz - pz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const y = groundY(x, z) + lift;
    pos.push(x - dz * width / 2, y, z + dx * width / 2, x + dz * width / 2, y, z - dx * width / 2);
    if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  // make sure normals point up
  const nn = g.attributes.normal; for (let i = 0; i < nn.count; i++) if (nn.getY(i) < 0) nn.setXYZ(i, -nn.getX(i), -nn.getY(i), -nn.getZ(i));
  return tint(g.toNonIndexed(), color);
}

function buildCableCars(ctx) {
  const { group, updaters } = ctx;
  const LINES = [
    { a: [-1450, -700], b: [-140, -700] }, // California St over Nob Hill
    { a: [-1200, -700], b: [-1200, -1690] }, // Powell-Hyde down to the bay
    { a: [-800, -700], b: [-800, -1560] }, // Powell-Mason
  ];
  const tracks = [];
  for (const L of LINES) {
    const pts = []; const len = Math.hypot(L.b[0] - L.a[0], L.b[1] - L.a[1]);
    for (let u = 0; u <= len; u += 8) pts.push([lerp(L.a[0], L.b[0], u / len), lerp(L.a[1], L.b[1], u / len)]);
    L.len = len;
    tracks.push(trackRibbon(pts, 3.2, 0x7a6e66, 0.25));
    for (const s of [-0.7, 0.7]) {
      const off = pts.map(([x, z]) => (L.a[0] === L.b[0] ? [x + s, z] : [x, z + s]));
      tracks.push(trackRibbon(off, 0.35, 0x3d405b, 0.32));
    }
  }
  group.add(merged(tracks, vc({ roughness: 0.9 }), { cast: false, receive: false }));
  // the cars: maroon and cream with a dark roof, open ends, a brass pole at each corner
  const parts = [
    rb(2.4, 1.0, 6.4, 0.18, 0xb8332e, 0, 0.35, 0),
    rb(2.3, 1.0, 5.2, 0.1, 0xf4e3c0, 0, 1.35, 0),
    rb(2.2, 0.75, 5.0, 0.1, 0x3d5a80, 0, 1.45, 0),
    rb(2.7, 0.22, 8.2, 0.12, 0x5a3a2e, 0, 2.4, 0),
    rb(2.4, 0.2, 1.2, 0.06, 0x8a5a3b, 0, 0.9, 3.6), rb(2.4, 0.2, 1.2, 0.06, 0x8a5a3b, 0, 0.9, -3.6),
    cyl(0.06, 0.06, 1.4, 0xe9c46a, 1.1, 1.0, 3.9, 5), cyl(0.06, 0.06, 1.4, 0xe9c46a, -1.1, 1.0, 3.9, 5),
    cyl(0.06, 0.06, 1.4, 0xe9c46a, 1.1, 1.0, -3.9, 5), cyl(0.06, 0.06, 1.4, 0xe9c46a, -1.1, 1.0, -3.9, 5),
    box(2.0, 0.25, 7.2, 0x2b2d42, 0, 0.1, 0),
  ];
  const carGeo = mergeGeometries(parts.map((g) => std(g)), false);
  const cars = [];
  [[0, 0.1], [0, 0.6], [1, 0.3], [1, 0.8], [2, 0.5]].forEach(([li, ph]) => cars.push({ L: LINES[li], ph, sp: 1 / (LINES[li].len / 4.2) }));
  const mesh = instanced(carGeo, vc({ roughness: 0.6 }), cars.map(() => [0, 0, 0]));
  group.add(mesh);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), s = new THREE.Vector3(1.5, 1.5, 1.5);
  updaters.push((dt, t) => {
    cars.forEach((c, i) => {
      const w = (t * c.sp + c.ph) % 2, u = w < 1 ? w : 2 - w; // back and forth along the line
      const ease = u * u * (3 - 2 * u) * 0.15 + u * 0.85;
      const x = lerp(c.L.a[0], c.L.b[0], ease), z = lerp(c.L.a[1], c.L.b[1], ease);
      const dx = c.L.b[0] - c.L.a[0], dz = c.L.b[1] - c.L.a[1], l = Math.hypot(dx, dz);
      const y0 = groundY(x - dx / l * 4, z - dz / l * 4), y1 = groundY(x + dx / l * 4, z + dz / l * 4);
      e.set(-Math.atan2(y1 - y0, 8), Math.atan2(dx, dz), 0);
      m.compose(p.set(x, (y0 + y1) / 2 + 0.3, z), q.setFromEuler(e), s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
}

// --- Chinatown -------------------------------------------------------------------------------------
function ctTex() {
  // one tile = 4 bays x 4 storeys: windows with green and red balcony rails
  return canvasTexture(256, 256, (g, w) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, w);
    for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) {
      const x = fx * 64 + 14, y = fy * 64 + 12;
      g.fillStyle = '#5a6f80'; g.fillRect(x, y, 36, 34);
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + 4, y, 5, 34);
      g.fillStyle = fy % 2 ? '#2f8a6a' : '#c9473a'; g.fillRect(fx * 64 + 6, y + 36, 52, 6);
      for (let k = 0; k < 6; k++) g.fillRect(fx * 64 + 8 + k * 9, y + 26, 2, 10);
    }
  }, { repeat: null });
}

export function buildChinatown(ctx) {
  const { group, updaters, night, r } = ctx;
  const Q = RESERVED[0];
  const walls = [], deco = [], lanternPos = [];
  const tex = ctTex(); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const wallCols = [0xf1e3c8, 0xe9d8c0, 0xf4c8b0, 0xd98a6a, 0xf4e3b0, 0xbcd6c4, 0xf7c6c7, 0xe8b4a0];
  const build = (x, z, w, d, h, ry) => {
    const gy = groundY(x, z);
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv, nrm = g.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(nrm.getY(i)) > 0.5) { uv.setXY(i, 0.01, 0.99); continue; }
      const along = Math.abs(nrm.getX(i)) > 0.5 ? d : w;
      uv.setXY(i, uv.getX(i) * along / 14, uv.getY(i) * h / 14);
    }
    place(g, x, gy + h / 2, z, 0, ry);
    tint(g, r.pick(wallCols), 0.06, r); bakeAO(g, gy, h * 0.7, 0.8);
    walls.push(g);
    const top = gy + h;
    deco.push(rb(w + 0.8, 0.9, d + 0.8, 0.3, 0xc9473a, x, top - 0.4, z, ry));
    if (r() < 0.4) {
      // a pagoda roof: red eaves under a jade pyramid
      deco.push(rb(w * 0.9, 0.6, d * 0.9, 0.3, 0xc9473a, x, top + 0.5, z, ry));
      deco.push(place(tint(new THREE.ConeGeometry(Math.max(w, d) * 0.62, h * 0.32, 4, 1), 0x2f9a78), x, top + 1.1 + h * 0.16, z, 0, ry + Math.PI / 4, 0, w / Math.max(w, d), 1, d / Math.max(w, d)));
      deco.push(cyl(0.25, 0.25, 2.2, 0xe9c46a, x, top + 1.1 + h * 0.32, z, 6));
    } else if (r() < 0.5) {
      deco.push(rb(w * 0.35, 2.4, d * 0.3, 0.3, 0xc8c2b8, x + w * 0.15, top + 0.4, z, ry));
      if (r() < 0.5) deco.push(rb(w * 0.6, 0.4, d * 0.4, 0.1, 0x7fb86a, x - w * 0.1, top + 0.4, z - d * 0.2, ry));
    }
    // a vertical shop sign on the street face
    if (r() < 0.6) {
      const fx = x + Math.sin(ry) * (-d / 2 - 0.8), fz = z + Math.cos(ry) * (-d / 2 - 0.8);
      deco.push(rb(0.5, 4.5, 1.6, 0.2, r.pick([0xe63946, 0xffd166, 0xc9473a, 0x2f9a78]), fx, gy + 4, fz, ry + Math.PI / 2));
    }
    // a striped awning over the shop
    deco.push(place(tint(new THREE.BoxGeometry(w * 0.9, 0.3, 2.2), r.pick([0xe63946, 0x2f9a78, 0xffd166])), x + Math.sin(ry) * (-d / 2 - 1.0), gy + 3.6, z + Math.cos(ry) * (-d / 2 - 1.0), -0.35, ry, 0));
  };
  // lots along the four sides of each block in the district
  for (let bx = -700; bx < -400; bx += 100) for (let bz = -1100; bz < -740; bz += 100) {
    for (const side of [0, 1]) for (let k = 0; k < 9; k++) {
      const x = bx + 10 + k * 10 + r.range(-0.5, 0.5), z = bz + (side ? 88 : 12);
      if (x < Q.x0 + 6 || x > Q.x1 - 6 || z < Q.z0 || z > Q.z1 || terrain(x, z) < 1.5) continue;
      build(x, z, r.range(8.5, 9.8), r.range(14, 20), r.range(11, 19), side ? Math.PI : 0);
    }
    // and facing the north-south streets (Grant, Stockton)
    for (const side of [0, 1]) for (let k = 0; k < 6; k++) {
      const x = bx + (side ? 88 : 12), z = bz + 24 + k * 10 + r.range(-0.5, 0.5);
      if (x < Q.x0 || x > Q.x1 || z < Q.z0 + 6 || z > Q.z1 - 6 || terrain(x, z) < 1.5) continue;
      build(x, z, r.range(8.5, 9.8), r.range(14, 20), r.range(11, 19), side ? -Math.PI / 2 : Math.PI / 2);
    }
  }
  // red lanterns strung across Grant Ave (x = -500) and the cross streets
  for (let z = Q.z0 + 12; z < Q.z1 - 8; z += 13) {
    const gy = groundY(-500, z);
    for (let k = 0; k <= 6; k++) { const u = k / 6; lanternPos.push([-500 - 7 + u * 14, gy + 9 - Math.sin(u * Math.PI) * 1.4, z]); }
  }
  for (const z of [-800, -900, -1000]) for (let x = Q.x0 + 14; x < Q.x1 - 8; x += 13) {
    const gy = groundY(x, z);
    for (let k = 0; k <= 6; k++) { const u = k / 6; lanternPos.push([x, gy + 9 - Math.sin(u * Math.PI) * 1.4, z - 7 + u * 14]); }
  }
  // the Dragon Gate at Bush and Grant
  {
    const x = -500, z = -748, gy = groundY(x, z);
    for (const s of [-1, 1]) deco.push(rb(2.6, 9, 2.6, 0.3, 0xece2d0, x + s * 7.5, gy, z), rb(1.6, 6.5, 1.6, 0.3, 0xece2d0, x + s * 13, gy, z));
    deco.push(rb(17, 1.2, 3.6, 0.3, 0xc9473a, x, gy + 9, z), rb(19, 1.0, 5.2, 0.4, 0x2f9a78, x, gy + 10.2, z), place(tint(new THREE.ConeGeometry(6, 2.6, 4), 0x2f9a78), x, gy + 12.4, z, 0, Math.PI / 4, 0, 1.6, 1, 0.45));
    for (const s of [-1, 1]) deco.push(rb(6, 0.8, 3.8, 0.3, 0x2f9a78, x + s * 13, gy + 6.5, z), place(tint(new THREE.ConeGeometry(2.6, 1.4, 4), 0x2f9a78), x + s * 13, gy + 7.9, z, 0, Math.PI / 4, 0, 1.5, 1, 0.8));
    deco.push(rb(4, 2, 0.6, 0.2, 0xffd166, x, gy + 7.4, z - 1.2));
  }
  group.add(merged(walls, new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, roughness: 0.8 }), { cast: false, receive: false }));
  group.add(merged(deco, vc({ roughness: 0.7 }), { cast: false, receive: false }));
  const lanternMat = new THREE.MeshStandardMaterial({ color: 0xe63946, emissive: 0xff5a3a, emissiveIntensity: 0, roughness: 0.6 });
  const lanterns = instanced(new THREE.SphereGeometry(0.75, 8, 6).scale(1, 1.2, 1), lanternMat, lanternPos.map(([x, y, z]) => [x, y, z]));
  group.add(lanterns);
  night.push({ mat: lanternMat, max: 1.3 });
  void updaters;
}

// --- North Beach: Washington Square and Saints Peter and Paul ------------------------------------
function parkSlab(parts, [x0, x1, z0, z1], color = 0x86b968) {
  for (let x = x0 + 5; x < x1; x += 10) for (let z = z0 + 5; z < z1; z += 10) parts.push(box(10.2, 1.2, 10.2, color, x, groundY(x, z) - 0.7, z));
}

export function buildParks(ctx) {
  const parts = [];
  for (const q of RESERVED) if (q.park) parkSlab(parts, q.park);
  ctx.group.add(merged(parts, vc({ roughness: 1 }), { cast: false, receive: false }));
}

export function buildNorthBeach(ctx) {
  const { group, treesPos, r } = ctx;
  const [px0, px1, pz0, pz1] = RESERVED[1].park;
  for (let i = 0; i < 26; i++) {
    const x = r.range(px0 + 6, px1 - 6), z = r.range(pz0 + 6, pz1 - 6);
    if (Math.abs(x - (px0 + px1) / 2) < 6 || Math.abs(z - (pz0 + pz1) / 2 + (x - (px0 + px1) / 2)) < 5) continue; // the paths
    treesPos.push([x, z]);
  }
  const parts = [];
  // paths crossing the square
  const cx = (px0 + px1) / 2, cz = (pz0 + pz1) / 2, gy = groundY(cx, cz);
  parts.push(box(6, 0.4, 96, 0xf2e2c4, cx, gy, cz), box(6, 0.4, 130, 0xf2e2c4, cx, gy, cz, Math.PI / 4));
  parts.push(cyl(3, 3.2, 1, 0xd8d0c4, cx, gy, cz, 16), cyl(0.5, 0.6, 4, 0xece2d0, cx, gy + 1, cz, 8));
  // the church on the north side, facing the square, its twin spires a little taller than life
  const x = -650, z = -1440, g0 = groundY(x, z) - 1, W = 26, L = 46, H = 20, ST = 0xf6f0e4, TR = 0xe8dcc8;
  parts.push(rb(W, H, L, 1.2, ST, x, g0, z));
  parts.push(place(tint(new THREE.CylinderGeometry(W * 0.62, W * 0.62, L, 3, 1).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), 0x8a9aa8), x, g0 + H + 3, z, 0, 0, 0, 1, 0.5, 1));
  parts.push(rb(W + 2, 3, 3, 0.6, TR, x, g0 + H - 1, z + L / 2 - 1));
  for (const s of [-1, 1]) {
    const tx = x + s * (W / 2 - 3.5), tz = z + L / 2 - 3.5;
    parts.push(rb(8, 40, 8, 0.8, ST, tx, g0, tz), rb(9, 2, 9, 0.6, TR, tx, g0 + 26, tz), rb(9, 2, 9, 0.6, TR, tx, g0 + 40, tz));
    parts.push(rb(6.2, 8, 6.2, 0.6, ST, tx, g0 + 42, tz), place(tint(new THREE.ConeGeometry(3.6, 14, 8), ST), tx, g0 + 57, tz));
    for (const a of [0, Math.PI / 2]) parts.push(place(tint(new THREE.BoxGeometry(2.4, 4.2, 0.4), 0x3d5a80), tx + Math.sin(a) * 4.05, g0 + 33, tz + Math.cos(a) * 4.05, 0, a, 0));
    parts.push(beam(tx, g0 + 64, tz, tx, g0 + 67, tz, 0.35, 0xe9c46a), beam(tx - 1, g0 + 66, tz, tx + 1, g0 + 66, tz, 0.3, 0xe9c46a));
  }
  // rose window and doors on the facade
  parts.push(place(tint(new THREE.CylinderGeometry(3.4, 3.4, 0.6, 20).rotateX(Math.PI / 2), 0x5a7a9a), x, g0 + 14, z + L / 2 + 0.2));
  parts.push(place(tint(new THREE.TorusGeometry(3.6, 0.45, 6, 20), TR), x, g0 + 14, z + L / 2 + 0.3));
  for (const s of [-1, 0, 1]) parts.push(rb(3, 6, 0.6, 0.6, 0x6a4a3a, x + s * 5, g0 + 1, z + L / 2 + 0.2));
  group.add(merged(parts, vc({ roughness: 0.8 }), { cast: false, receive: false }));
}

// --- Lombard Street: eight switchbacks between hydrangea beds ------------------------------------
export function buildLombard(ctx) {
  const { group, r } = ctx;
  const x0 = -1200, x1 = -1100, zc = -1400;
  const road = [], parts = [], flowers = [];
  // the zigzag, as a list of points down the hill (east)
  const pts = [];
  const turns = 8;
  for (let i = 0; i <= turns * 6; i++) {
    const u = i / (turns * 6);
    const x = lerp(x0 + 4, x1 - 4, u);
    const z = zc + Math.sin(u * turns * Math.PI) * 9.5;
    pts.push([x, z]);
  }
  road.push(trackRibbon(pts, 6.5, 0xc4583e, 0.7));
  // hedges and flower beds along the curves
  for (let x = x0 + 3; x < x1 - 3; x += 3.2) for (let z = zc - 14; z <= zc + 14; z += 3.2) {
    const u = (x - x0 - 4) / (x1 - x0 - 8);
    const rz = zc + Math.sin(u * turns * Math.PI) * 9.5;
    if (Math.abs(z - rz) < 4.6) continue;
    const gy = groundY(x, z);
    parts.push(rb(3.0, 0.8, 3.0, 0.4, r.pick([0x5fa052, 0x6fae5a, 0x4f8f45]), x, gy, z));
    if (r() < 0.75) flowers.push([x + r.range(-1, 1), gy + 0.9, z + r.range(-1, 1), 0, r.range(0.8, 1.3), 1, 1, r.pick([0xef7aa8, 0xe63946, 0xf7aef8, 0xffd166, 0xb388eb])]);
  }
  // houses stepping down either side
  for (const s of [-1, 1]) for (let x = x0 + 5; x < x1; x += 9) {
    const z = zc + s * 20, gy = groundY(x, z), h = r.range(9, 13);
    parts.push(rb(8.2, h, 12, 0.5, r.pick(PASTEL), x, gy, z), rb(8.8, 0.8, 12.6, 0.3, 0xfff8ee, x, gy + h, z));
  }
  group.add(merged([...road, ...parts], vc({ roughness: 0.85 }), { cast: false, receive: false }));
  group.add(instanced(new THREE.IcosahedronGeometry(0.9, 0), vc({ roughness: 1, flatShading: true }), flowers));
}

// --- Pier 39 and its sea lions ---------------------------------------------------------------------
export function buildPier39(ctx) {
  const { group, updaters, r } = ctx;
  const x = -130, z0 = -1605, z1 = -1880, top = SEA + 4;
  const parts = [];
  parts.push(box(64, 6, z0 - z1, 0xb8a890, x, SEA - 2, (z0 + z1) / 2), box(66, 0.6, z0 - z1 + 2, 0x9a8470, x, top, (z0 + z1) / 2));
  // two rows of weathered-wood shops, two storeys, with pitched roofs and flags
  const woods = [0xd9b48a, 0xc9a27a, 0xe8d8b0, 0xa7c4d9, 0xe0b487, 0xbcd6c4];
  for (const s of [-1, 1]) for (let z = z0 - 14; z > z1 + 40; z -= 17) {
    const bx = x + s * 17, h = r.range(8, 11), col = r.pick(woods);
    parts.push(rb(16, h, 14, 0.5, col, bx, top + 0.6, z));
    parts.push(place(tint(new THREE.CylinderGeometry(9, 9, 15, 3, 1).rotateZ(Math.PI / 2), new THREE.Color(col).offsetHSL(0, 0, -0.25).getHex()), bx, top + 0.6 + h + 2, z, 0, 0, 0, 1, 0.45, 1));
    parts.push(box(16.5, 0.5, 2.6, 0xfff8ee, bx, top + 4.2, z + s * 0 - 7.6));
    if (r() < 0.5) {
      parts.push(cyl(0.15, 0.15, 7, 0xf4efe2, bx, top + 0.6 + h + 4, z, 4));
      parts.push(place(tint(new THREE.BoxGeometry(0.1, 1.6, 2.6), r.pick([0xe63946, 0x457b9d, 0xffd166, 0x2a9d8f])), bx, top + 0.6 + h + 10, z + 1.3));
    }
  }
  // the carousel at the far end: striped canopy, gold pole, little horses
  {
    const cz = z1 + 22;
    parts.push(cyl(11, 11, 1.2, 0xf4efe2, x, top + 0.6, cz, 24), cyl(0.5, 0.5, 9, 0xe9c46a, x, top + 1.8, cz, 8));
    const cone = new THREE.ConeGeometry(12.5, 5, 16, 1); cone.translate(0, top + 9.5, 0); cone.translate(x, 0, cz);
    const cc = tint(cone.toNonIndexed(), 0xffffff), cp = cc.attributes.position, ccol = cc.attributes.color;
    for (let i = 0; i < cp.count; i += 3) {
      const a = Math.atan2(cp.getZ(i) + cp.getZ(i + 1) + cp.getZ(i + 2) - cz * 3, cp.getX(i) + cp.getX(i + 1) + cp.getX(i + 2) - x * 3);
      const c = new THREE.Color(Math.floor((a + Math.PI) / (Math.PI / 8)) % 2 ? 0xe63946 : 0xfff8ee);
      for (let k = 0; k < 3; k++) ccol.setXYZ(i + k, c.r, c.g, c.b);
    }
    parts.push(cc);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; parts.push(rb(1, 1.6, 2.4, 0.4, r.pick([0xfff8ee, 0xf6e3a1, 0xf7c6c7]), x + Math.cos(a) * 8, top + 3, cz + Math.sin(a) * 8, -a)); }
  }
  // K-dock: floating platforms off the west side
  const docks = [];
  for (let i = 0; i < 5; i++) docks.push([x - 52, -1690 - i * 26]);
  for (const [dx, dz] of docks) parts.push(rb(18, 1.2, 14, 0.4, 0x9a8f80, dx, SEA - 0.3, dz));
  group.add(merged(parts, vc({ roughness: 0.85 }), { cast: false, receive: false }));
  // sea lions, lazing in heaps; a few lift their heads now and then
  const lions = [];
  for (const [dx, dz] of docks) for (let k = 0; k < 9; k++) lions.push({ x: dx + r.range(-7.5, 7.5), z: dz + r.range(-5.5, 5.5), ry: r() * 6, ph: r() * 10, col: r.pick([0x6a4a34, 0x7a5a40, 0x8a6a4a, 0x5a4030]) });
  const lionGeo = mergeGeometries([
    std(new THREE.CapsuleGeometry(0.55, 1.9, 4, 8).rotateX(Math.PI / 2).scale(1, 0.7, 1).translate(0, 0.45, 0)),
    std(new THREE.SphereGeometry(0.42, 8, 6).translate(0, 0.85, 1.35)),
    std(new THREE.ConeGeometry(0.5, 0.8, 4).rotateX(-Math.PI / 2).scale(1.6, 0.25, 1).translate(0, 0.25, -1.6)),
  ], false);
  const mesh = instanced(lionGeo, vc({ roughness: 0.6 }), lions.map((l) => [l.x, SEA + 0.9, l.z, l.ry, 1.7, 1.7, 1.7, l.col]));
  group.add(mesh);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(1.7, 1.7, 1.7);
  updaters.push((dt, t) => {
    lions.forEach((l, i) => {
      if (i % 3) return; // only some of them move
      const lift = Math.max(0, Math.sin(t * 0.4 + l.ph)) ** 3 * 0.45;
      m.compose(p.set(l.x, SEA + 0.9, l.z), q.setFromEuler(e.set(-lift, l.ry, 0, 'YXZ')), s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
}

// --- the Marina: yacht harbor in front of Marina Green --------------------------------------------
export function buildMarina(ctx) {
  const { group, r, quality } = ctx;
  const parts = [], boats = [], masts = [];
  const zDock = -1985;
  for (let i = 0; i < 6; i++) {
    const x = -3420 + i * 70;
    parts.push(box(4, 1.2, 90, 0xd8ccb8, x, SEA - 0.2, zDock - 45));
    for (let k = 0; k < 10; k++) for (const s of [-1, 1]) {
      if (r() < 0.3 || (quality === 'low' && r() < 0.5)) continue;
      const bx = x + s * 8, bz = zDock - 6 - k * 8.5;
      boats.push([bx, SEA + 0.6, bz, 0, 1, 1, 1, r.pick([0xffffff, 0xf4efe2, 0xbde0fe, 0xffffff])]);
      if (r() < 0.7) masts.push(bx, SEA + 1, bz, bx, SEA + r.range(12, 18), bz);
    }
  }
  parts.push(box(560, 3, 8, 0xc8bca8, -3250, SEA - 1, zDock + 4));
  group.add(merged(parts, vc({ roughness: 0.85 }), { cast: false, receive: false }));
  const hull = mergeGeometries([std(new THREE.CapsuleGeometry(1.3, 6, 4, 8).rotateX(Math.PI / 2).scale(1, 0.55, 1)), std(rb(1.6, 1, 3, 0.3, 0xfff8ee, 0, 0.3, -0.5))], false);
  group.add(instanced(hull, vc({ roughness: 0.5 }), boats));
  const mg2 = new THREE.BufferGeometry(); mg2.setAttribute('position', new THREE.Float32BufferAttribute(masts, 3));
  group.add(new THREE.LineSegments(mg2, new THREE.LineBasicMaterial({ color: 0xf4efe2 })));
}

// --- Alcatraz: the cellhouse, the lighthouse and its sweeping beam, the water tower ---------------
export function buildAlcatraz(ctx) {
  const { group, updaters, night } = ctx;
  const cx = -700, cz = -3150, ay = GROUND + terrain(cx, cz);
  const parts = [];
  // terraced rock and scrub
  parts.push(rb(190, 14, 90, 6, 0xb8a890, cx, ay - 22, cz), rb(150, 10, 70, 5, 0x8aa868, cx - 5, ay - 9, cz + 2));
  // the cellhouse: long and pale, with rows of dark windows
  parts.push(rb(96, 13, 30, 1.2, 0xece2d0, cx, ay - 1, cz), rb(98, 1.2, 32, 0.4, 0xd8ccb8, cx, ay + 12, cz));
  for (const s of [-1, 1]) for (let i = 0; i < 16; i++) parts.push(box(2.6, 6, 0.4, 0x5a6878, cx - 42 + i * 5.6, ay + 3, cz + s * 15.1));
  // the warden's house, the guard tower, the dock building
  parts.push(rb(16, 9, 12, 0.8, 0xc9b49a, cx - 58, ay - 4, cz - 10), rb(18, 12, 14, 0.8, 0xe8dcc8, cx + 70, ay - 22, cz + 34));
  // lighthouse: a tapered white tower with a lantern room
  const lx = cx - 60, lz = cz + 6;
  parts.push(cyl(2.4, 3.6, 30, 0xfbf6ec, lx, ay - 4, lz, 10), cyl(3.4, 3.4, 1, 0x3d405b, lx, ay + 26, lz, 10), cyl(2.4, 2.4, 0.6, 0x3d405b, lx, ay + 30.5, lz, 10));
  parts.push(place(tint(new THREE.ConeGeometry(2.8, 3, 10), 0x3d405b), lx, ay + 32.4, lz));
  // water tower on legs, west end
  const wx = cx + 52, wz = cz - 22;
  for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) parts.push(beam(wx + dx, ay - 6, wz + dz, wx + dx * 0.7, ay + 18, wz + dz * 0.7, 0.8, 0xf4efe2));
  parts.push(cyl(6, 6, 9, 0xfbf6ec, wx, ay + 18, wz, 14), place(tint(new THREE.ConeGeometry(6.4, 3, 14), 0xd8ccb8), wx, ay + 28.5, wz));
  group.add(merged(parts, vc({ roughness: 0.85 }), { cast: false, receive: false }));
  // trees in the old gardens
  const trees = [];
  for (let i = 0; i < 14; i++) trees.push([cx - 80 + i * 11, ay - 4, cz + 34 + (i % 3) * 3, 0, 4, 4, 4, [0x5fa052, 0x6fae5a][i % 2]]);
  group.add(instanced(new THREE.IcosahedronGeometry(1, 1).translate(0, 1, 0), vc({ roughness: 1, flatShading: true }), trees));
  // the lantern and its beam
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xfff0b0, emissiveIntensity: 0 });
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 3.4, 10), lampMat); lamp.position.set(lx, ay + 28.6, lz); group.add(lamp);
  night.push({ mat: lampMat, max: 2 });
  // a soft wedge of light that fades out with distance, so it never reads as a solid bar
  const fade = canvasTexture(8, 128, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, '#666'); gr.addColorStop(1, '#000'); c.fillStyle = gr; c.fillRect(0, 0, w, h); }, { srgb: false });
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff2c8, alphaMap: fade, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const beamGeo = new THREE.ConeGeometry(55, 420, 16, 1, true).translate(0, -210, 0).rotateZ(Math.PI / 2);
  const beamPivot = new THREE.Group(); beamPivot.position.copy(lamp.position); group.add(beamPivot);
  beamPivot.add(new THREE.Mesh(beamGeo, beamMat));
  updaters.push((dt, t) => { beamPivot.rotation.y = t * 0.5; });
  return { beamMat };
}

// --- Embarcadero pier sheds: a bulkhead front with an arch and a pitched shed roof ------------------
export function pierShed(parts, x, z, len, ry, r) {
  const c = Math.cos(ry), s = Math.sin(ry);
  // local +x runs out along the pier from the shore end
  const at = (u, v) => [x + u * c + v * s, z - u * s + v * c];
  const col = r.pick([0xe8dcc0, 0xf1e3c8, 0xe0d0b8, 0xd8ccb8]);
  let [px, pz] = at(len / 2 - 10, 0);
  parts.push(rbc(len - 14, 9, 32, 0.8, col, px, SEA + 9.5, pz, 0, ry, 0));
  parts.push(place(tint(new THREE.CylinderGeometry(17, 17, len - 14, 3, 1).rotateZ(Math.PI / 2), 0x9aa8a8), px, SEA + 16.5, pz, 0, ry, 0, 1, 0.32, 1));
  [px, pz] = at(-4, 0);
  parts.push(rbc(4, 16, 40, 0.8, col, px, SEA + 13, pz, 0, ry, 0));
  parts.push(place(tint(new THREE.CylinderGeometry(6, 6, 1, 14, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2), 0x5a6878), px - 0.5 * c, SEA + 9, pz + 0.5 * s, 0, ry, 0));
  parts.push(rbc(4.6, 1.2, 41, 0.4, 0xfff8ee, px, SEA + 21.2, pz, 0, ry, 0));
}
