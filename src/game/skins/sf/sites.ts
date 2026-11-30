// Hand-made touches on top of the data city, each at its true coordinates: Chinatown's lanterns and
// Dragon Gate, Saints Peter and Paul on Washington Square, Lombard's switchbacks and flower beds, Pier
// 39's carousel and sea lions, the Marina's yacht harbor, Alcatraz, the Painted Ladies, and the three
// cable car lines on their real streets. The OSM footprints at these sites are skipped (see
// EXCLUDE), so the models stand in for them.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box, canvasTexture, cyl, lerp, merged, place, tint, vc, rng } from '../../util.js';
import { SEA, groundY, isWater, ll, rawElev } from './geo.js';
import { rb, beam, instanced, type CityCtx, type Inst } from './kit.js';

// lat/lon of the hand-made sites
export const SITES = {
  salesforce: [37.78977, -122.39694],
  transamerica: [37.79519, -122.40279],
  coit: [37.80239, -122.40581],
  ferry: [37.79554, -122.39338],
  church: [37.80142, -122.41047],
  washSq: [37.80080, -122.41010],
  palace: [37.80283, -122.44842],
  alcatraz: [37.82672, -122.42290],
  pier39: [37.80867, -122.40981],
  kdock: [37.80920, -122.41140],
  lombardW: [37.80208, -122.41880], lombardE: [37.80181, -122.41742],
  ladiesN: [37.77656, -122.43270], ladiesS: [37.77598, -122.43258],
  dragonGate: [37.79068, -122.40570], grantN: [37.79770, -122.40705],
  marinaHarbor: [37.80660, -122.44100],
} satisfies Record<string, [number, number]>;
// footprints the models replace: [site, radius m]
/** A footprint the city's own buildings stay out of: a circle of radius r. */
export interface Exclusion { x: number; z: number; r: number }
export function exclusions(): Exclusion[] {
  const list: [keyof typeof SITES, number][] = [['salesforce', 45], ['transamerica', 42], ['coit', 22], ['ferry', 95], ['church', 30], ['palace', 70], ['alcatraz', 260]];
  const out = list.map(([k, r]) => { const [x, z] = ll(...SITES[k]); return { x, z, r }; });
  // our own tower, which we're standing in
  out.push({ x: 0, z: 0, r: 55 });
  // the Painted Ladies' row
  const [ax, az] = ll(...SITES.ladiesN), [bx, bz] = ll(...SITES.ladiesS);
  for (let u = 0; u <= 1.001; u += 0.25) out.push({ x: lerp(ax, bx, u) + 2, z: lerp(az, bz, u), r: 12 });
  return out;
}

// Pieces that need uv + color to merge with mergeGeometries.
function std(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation = 0xffffff) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.attributes.color) tint(g, color);
  return g;
}
// a ribbon lying on the ground along a polyline
export function trackRibbon(points: [number, number][], width: number, color: THREE.ColorRepresentation, lift = 0.2) {
  const pos: number[] = [], idx: number[] = [];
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
  const nn = g.attributes.normal; for (let i = 0; i < nn.count; i++) if (nn.getY(i) < 0) nn.setXYZ(i, -nn.getX(i), -nn.getY(i), -nn.getZ(i));
  return tint(g.toNonIndexed(), color);
}
// a polyline resampled every `step` meters
function resample(pts: [number, number][], step: number) {
  const out: [number, number][] = [pts[0]];
  for (let k = 1; k < pts.length; k++) {
    const [ax, az] = pts[k - 1], [bx, bz] = pts[k], L = Math.hypot(bx - ax, bz - az);
    for (let t = step; t < L; t += step) out.push([ax + (bx - ax) * t / L, az + (bz - az) * t / L]);
    out.push(pts[k]);
  }
  return out;
}

// --- cable cars: California, Powell-Hyde and Powell-Mason, on their real streets --------------------
const LINES: [number, number][][] = [
  // California St, from Drumm up over Nob Hill to Van Ness
  [[37.79358, -122.39667], [37.79262, -122.40432], [37.79168, -122.41186], [37.79069, -122.41981], [37.79046, -122.42190]],
  // Powell-Hyde: Powell from Market, Jackson west to Hyde, Hyde down to Aquatic Park
  [[37.78478, -122.40782], [37.79533, -122.40991], [37.79457, -122.41764], [37.80632, -122.42015]],
  // Powell-Mason: Powell, Jackson to Mason, Mason to Columbus, Taylor to Bay
  [[37.78478, -122.40782], [37.79533, -122.40991], [37.79512, -122.41155], [37.80146, -122.41286], [37.80365, -122.41479], [37.80497, -122.41506]],
];
/** A cable car line resampled along its streets, with the distance along it at each point. */
interface CableLine { pts: [number, number][]; lens: number[]; len: number }
export function buildCableCars(ctx: CityCtx) {
  const { group, updaters } = ctx;
  const lines = LINES.map((L): CableLine => {
    const pts = resample(L.map((p) => ll(p[0], p[1])), 6);
    const lens = [0];
    for (let k = 1; k < pts.length; k++) lens.push(lens[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    return { pts, lens, len: lens.at(-1)! };
  });
  const tracks: THREE.BufferGeometry[] = [];
  for (const L of lines) {
    tracks.push(trackRibbon(L.pts, 3.4, 0x8a7e74, 0.35));
    tracks.push(trackRibbon(L.pts, 0.5, 0x3d405b, 0.42));
  }
  group.add(merged(tracks, vc({ roughness: 0.9 }), { cast: false, receive: false }));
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
  const cars = [[0, 0.1], [0, 0.6], [1, 0.3], [1, 0.8], [2, 0.5], [2, 0.05]].map(([li, ph]) => ({ L: lines[li], ph, sp: 4.2 / lines[li].len }));
  const mesh = instanced(carGeo, vc({ roughness: 0.6 }), cars.map(() => [0, 0, 0]));
  mesh.userData.noOutline = true;
  group.add(mesh);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), s = new THREE.Vector3(1.6, 1.6, 1.6);
  const at = (L: CableLine, u: number): [number, number] => {
    let k = 1; while (k < L.lens.length - 1 && L.lens[k] < u) k++;
    const t = (u - L.lens[k - 1]) / ((L.lens[k] - L.lens[k - 1]) || 1);
    return [lerp(L.pts[k - 1][0], L.pts[k][0], t), lerp(L.pts[k - 1][1], L.pts[k][1], t)];
  };
  updaters.push((dt, t) => {
    cars.forEach((c, i) => {
      const w = (t * c.sp + c.ph) % 2, u = (w < 1 ? w : 2 - w) * c.L.len; // up the line and back
      const [x0, z0] = at(c.L, Math.max(0, u - 4)), [x1, z1] = at(c.L, Math.min(c.L.len, u + 4));
      const y0 = groundY(x0, z0), y1 = groundY(x1, z1);
      e.set(-Math.atan2(y1 - y0, Math.hypot(x1 - x0, z1 - z0) || 1), Math.atan2(x1 - x0, z1 - z0), 0);
      m.compose(p.set((x0 + x1) / 2, (y0 + y1) / 2 + 0.4, (z0 + z1) / 2), q.setFromEuler(e), s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
}

// --- Chinatown: lanterns strung across Grant Ave, the Dragon Gate at Bush ------------------------------
export function buildChinatown(ctx: CityCtx) {
  const { group, night } = ctx;
  const deco: THREE.BufferGeometry[] = [], lanternPos: [number, number, number][] = [];
  const [gx, gz] = ll(...SITES.dragonGate), [nx, nz] = ll(...SITES.grantN);
  const L = Math.hypot(nx - gx, nz - gz), ux = (nx - gx) / L, uz = (nz - gz) / L; // up Grant Ave
  const px = -uz, pz = ux; // across it
  for (let t = 30; t < L - 10; t += 14) {
    const cx = gx + ux * t, cz = gz + uz * t, gy = groundY(cx, cz);
    for (let k = 0; k <= 6; k++) { const u = k / 6 - 0.5; lanternPos.push([cx + px * u * 15, gy + 9 - Math.cos(u * Math.PI) * 1.4, cz + pz * u * 15]); }
  }
  // the gate faces down Grant Ave (south)
  const gy = groundY(gx, gz), ry = Math.atan2(ux, uz);
  const P = (a: number, b: number) => [gx + px * a + ux * b, gz + pz * a + uz * b];
  for (const s of [-1, 1]) {
    let [x, z] = P(s * 7.5, 0); deco.push(rb(2.6, 9, 2.6, 0.3, 0xece2d0, x, gy, z, ry));
    [x, z] = P(s * 13, 0); deco.push(rb(1.6, 6.5, 1.6, 0.3, 0xece2d0, x, gy, z, ry), rb(6, 0.8, 3.8, 0.3, 0x2f9a78, x, gy + 6.5, z, ry + Math.PI / 2 * 0), place(tint(new THREE.ConeGeometry(2.6, 1.4, 4), 0x2f9a78), x, gy + 7.9, z, 0, ry + Math.PI / 4, 0, 1.5, 1, 0.8));
  }
  deco.push(rb(17, 1.2, 3.6, 0.3, 0xc9473a, gx, gy + 9, gz, ry + Math.PI / 2), rb(19, 1.0, 5.2, 0.4, 0x2f9a78, gx, gy + 10.2, gz, ry + Math.PI / 2));
  deco.push(place(tint(new THREE.ConeGeometry(6, 2.6, 4), 0x2f9a78), gx, gy + 12.4, gz, 0, ry + Math.PI / 4, 0, 1.6, 1, 0.45));
  group.add(merged(deco, vc({ roughness: 0.7 }), { cast: false, receive: false }));
  const lanternMat = new THREE.MeshStandardMaterial({ color: 0xe63946, emissive: 0xff5a3a, emissiveIntensity: 0, roughness: 0.6 });
  group.add(instanced(new THREE.SphereGeometry(0.75, 8, 6).scale(1, 1.2, 1), lanternMat, lanternPos.map(([x, y, z]) => [x, y, z])));
  night.push({ mat: lanternMat, max: 1.3 });
}

// --- North Beach: Saints Peter and Paul, facing Washington Square -----------------------------------
export function buildChurch(ctx: CityCtx) {
  const { group } = ctx;
  const parts: THREE.BufferGeometry[] = [];
  const [x, z] = ll(...SITES.church);
  const g0 = groundY(x, z) - 1, W = 26, L = 46, H = 20, ST = 0xf6f0e4, TR = 0xe8dcc8;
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
  parts.push(place(tint(new THREE.CylinderGeometry(3.4, 3.4, 0.6, 20).rotateX(Math.PI / 2), 0x5a7a9a), x, g0 + 14, z + L / 2 + 0.2));
  parts.push(place(tint(new THREE.TorusGeometry(3.6, 0.45, 6, 20), TR), x, g0 + 14, z + L / 2 + 0.3));
  for (const s of [-1, 0, 1]) parts.push(rb(3, 6, 0.6, 0.6, 0x6a4a3a, x + s * 5, g0 + 1, z + L / 2 + 0.2));
  group.add(merged(parts, vc({ roughness: 0.8 }), { cast: false, receive: false }));
}

// --- Lombard Street: eight switchbacks between hydrangea beds, Hyde down to Leavenworth --------------
export function buildLombard(ctx: CityCtx) {
  const { group } = ctx;
  const r = rng(39);
  const [ax, az] = ll(...SITES.lombardW), [bx, bz] = ll(...SITES.lombardE);
  const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, px = -uz, pz = ux;
  const P = (t: number, s: number): [number, number] => [ax + ux * t + px * s, az + uz * t + pz * s];
  const turns = 8, pts: [number, number][] = [];
  for (let i = 0; i <= turns * 6; i++) { const u = i / (turns * 6); pts.push(P(4 + u * (L - 8), Math.sin(u * turns * Math.PI) * 8)); }
  const parts = [trackRibbon(pts, 5.5, 0xc4583e, 0.6)], flowers: Inst[] = [];
  for (let t = 3; t < L - 3; t += 3.2) for (let s = -12; s <= 12; s += 3.2) {
    const u = (t - 4) / (L - 8), rs = Math.sin(u * turns * Math.PI) * 8;
    if (Math.abs(s - rs) < 4.2) continue;
    const [x, z] = P(t, s), gy = groundY(x, z);
    parts.push(rb(3.0, 0.8, 3.0, 0.4, r.pick([0x5fa052, 0x6fae5a, 0x4f8f45]), x, gy, z, Math.atan2(ux, uz)));
    if (r() < 0.75) flowers.push([x + r.range(-1, 1), gy + 0.9, z + r.range(-1, 1), 0, r.range(0.8, 1.3), 1, 1, r.pick([0xef7aa8, 0xe63946, 0xf7aef8, 0xffd166, 0xb388eb])]);
  }
  group.add(merged(parts, vc({ roughness: 0.85 }), { cast: false, receive: false }));
  group.add(instanced(new THREE.IcosahedronGeometry(0.9, 0), vc({ roughness: 1, flatShading: true }), flowers));
}

// --- Pier 39: the carousel at the end, and the sea lions on K-dock ------------------------------------
export function buildPier39(ctx: CityCtx) {
  const { group, updaters } = ctx;
  const r = rng(390);
  const parts: THREE.BufferGeometry[] = [];
  const [x, z] = ll(...SITES.pier39), top = SEA + 4;
  {
    parts.push(cyl(11, 11, 1.2, 0xf4efe2, x, top + 0.6, z, 24), cyl(0.5, 0.5, 9, 0xe9c46a, x, top + 1.8, z, 8));
    const cone = new THREE.ConeGeometry(12.5, 5, 16, 1); cone.translate(x, top + 9.5, z);
    const cc = tint(cone.toNonIndexed(), 0xffffff), cp = cc.attributes.position, ccol = cc.attributes.color;
    for (let i = 0; i < cp.count; i += 3) {
      const a = Math.atan2(cp.getZ(i) + cp.getZ(i + 1) + cp.getZ(i + 2) - z * 3, cp.getX(i) + cp.getX(i + 1) + cp.getX(i + 2) - x * 3);
      const c = new THREE.Color(Math.floor((a + Math.PI) / (Math.PI / 8)) % 2 ? 0xe63946 : 0xfff8ee);
      for (let k = 0; k < 3; k++) ccol.setXYZ(i + k, c.r, c.g, c.b);
    }
    parts.push(cc);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; parts.push(rb(1, 1.6, 2.4, 0.4, r.pick([0xfff8ee, 0xf6e3a1, 0xf7c6c7]), x + Math.cos(a) * 8, top + 3, z + Math.sin(a) * 8, -a)); }
  }
  const [kx, kz] = ll(...SITES.kdock);
  const docks: [number, number][] = [];
  for (let i = 0; i < 5; i++) docks.push([kx + (i % 2) * 20, kz - i * 22]);
  for (const [dx, dz] of docks) parts.push(rb(18, 1.2, 14, 0.4, 0x9a8f80, dx, SEA - 0.3, dz));
  group.add(merged(parts, vc({ roughness: 0.85 }), { cast: false, receive: false }));
  const lions: { x: number; z: number; ry: number; ph: number; col: number }[] = [];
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
      if (i % 3) return;
      const lift = Math.max(0, Math.sin(t * 0.4 + l.ph)) ** 3 * 0.45;
      m.compose(p.set(l.x, SEA + 0.9, l.z), q.setFromEuler(e.set(-lift, l.ry, 0, 'YXZ')), s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
}

// --- the Marina: little white boats and masts in the yacht harbor ------------------------------------
export function buildMarina(ctx: CityCtx) {
  const { group, quality } = ctx;
  const r = rng(51);
  const boats: Inst[] = [], masts: number[] = [];
  const [cx, cz] = ll(...SITES.marinaHarbor);
  for (let i = 0; i < 900 && boats.length < (quality === 'low' ? 60 : 150); i++) {
    const x = cx + r.range(-420, 420), z = cz + r.range(-160, 120);
    // in sheltered water, in rows
    if (!isWater(x, z) || rawElev(x, z) < -6) continue;
    const bx = Math.round(x / 12) * 12, bz = z;
    boats.push([bx, SEA + 0.6, bz, Math.PI / 2, 1, 1, 1, r.pick([0xffffff, 0xf4efe2, 0xbde0fe, 0xffffff])]);
    if (r() < 0.7) masts.push(bx, SEA + 1, bz, bx, SEA + r.range(12, 18), bz);
  }
  const hull = mergeGeometries([std(new THREE.CapsuleGeometry(1.3, 6, 4, 8).rotateX(Math.PI / 2).scale(1, 0.55, 1)), std(rb(1.6, 1, 3, 0.3, 0xfff8ee, 0, 0.3, -0.5))], false);
  group.add(instanced(hull, vc({ roughness: 0.5 }), boats));
  const mg2 = new THREE.BufferGeometry(); mg2.setAttribute('position', new THREE.Float32BufferAttribute(masts, 3));
  group.add(new THREE.LineSegments(mg2, new THREE.LineBasicMaterial({ color: 0xf4efe2 })));
}

// --- Alcatraz: the cellhouse, the lighthouse and its sweeping beam, the water tower -----------------
export function buildAlcatraz(ctx: CityCtx) {
  const { group, updaters, night } = ctx;
  const [cx, cz] = ll(...SITES.alcatraz), ay = groundY(cx, cz);
  const parts: THREE.BufferGeometry[] = [];
  parts.push(rb(150, 10, 70, 5, 0x8aa868, cx - 5, ay - 10, cz + 2));
  // the cellhouse runs roughly north-south up the island's spine
  const ry = Math.PI / 2 - 0.25;
  parts.push(rb(96, 13, 30, 1.2, 0xece2d0, cx, ay - 1, cz, ry), rb(98, 1.2, 32, 0.4, 0xd8ccb8, cx, ay + 12, cz, ry));
  const ax = Math.sin(ry + Math.PI / 2), az = Math.cos(ry + Math.PI / 2), bxn = Math.sin(ry), bzn = Math.cos(ry);
  for (const s of [-1, 1]) for (let i = 0; i < 16; i++) { const t = -42 + i * 5.6; parts.push(box(2.6, 6, 0.4, 0x5a6878, cx + ax * t + bxn * s * 15.1, ay + 3, cz + az * t + bzn * s * 15.1, ry)); }
  // lighthouse at the south end, water tower at the north
  const lx = cx - ax * 58, lz = cz - az * 58, lg = groundY(lx, lz);
  parts.push(cyl(2.4, 3.6, 30, 0xfbf6ec, lx, lg - 2, lz, 10), cyl(3.4, 3.4, 1, 0x3d405b, lx, lg + 28, lz, 10), cyl(2.4, 2.4, 0.6, 0x3d405b, lx, lg + 32.5, lz, 10));
  parts.push(place(tint(new THREE.ConeGeometry(2.8, 3, 10), 0x3d405b), lx, lg + 34.4, lz));
  const wx = cx + ax * 70, wz = cz + az * 70, wg = groundY(wx, wz);
  for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) parts.push(beam(wx + dx, wg - 2, wz + dz, wx + dx * 0.7, wg + 22, wz + dz * 0.7, 0.8, 0xf4efe2));
  parts.push(cyl(6, 6, 9, 0xfbf6ec, wx, wg + 22, wz, 14), place(tint(new THREE.ConeGeometry(6.4, 3, 14), 0xd8ccb8), wx, wg + 32.5, wz));
  parts.push(rb(16, 9, 12, 0.8, 0xc9b49a, lx + ax * 8 + 10, lg - 2, lz + az * 8, ry));
  group.add(merged(parts, vc({ roughness: 0.85 }), { cast: false, receive: false }));
  const trees: Inst[] = [];
  for (let i = 0; i < 14; i++) { const t = -70 + i * 10, tx = cx + ax * t + bxn * 28, tz = cz + az * t + bzn * 28; trees.push([tx, groundY(tx, tz) - 1, tz, 0, 4, 4, 4, [0x5fa052, 0x6fae5a][i % 2]]); }
  group.add(instanced(new THREE.IcosahedronGeometry(1, 1).translate(0, 1, 0), vc({ roughness: 1, flatShading: true }), trees));
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xfff0b0, emissiveIntensity: 0 });
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 3.4, 10), lampMat); lamp.position.set(lx, lg + 30.6, lz); group.add(lamp);
  night.push({ mat: lampMat, max: 2 });
  // a soft wedge of light that fades out with distance, so it never reads as a solid bar
  const fade = canvasTexture(8, 128, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, '#666'); gr.addColorStop(1, '#000'); c.fillStyle = gr; c.fillRect(0, 0, w, h); }, { srgb: false });
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff2c8, alphaMap: fade, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const beamGeo = new THREE.ConeGeometry(55, 420, 16, 1, true).translate(0, -210, 0).rotateZ(Math.PI / 2);
  const beamPivot = new THREE.Group(); beamPivot.position.copy(lamp.position); group.add(beamPivot);
  beamPivot.add(new THREE.Mesh(beamGeo, beamMat));
  updaters.push((dt, t) => { beamPivot.rotation.y = t * 0.5; });
  return { beamMat, lamp: lamp.position.clone() };
}

// --- the Painted Ladies on Steiner St, facing Alamo Square -------------------------------------------
const LADIES = [0xf2c1b0, 0xa8d0c8, 0xf6e3a1, 0xc8b8e0, 0xf7c6c7, 0xb8e0d2, 0xfde8c8];
export function buildPaintedLadies(ctx: CityCtx) {
  const { group } = ctx;
  const parts: THREE.BufferGeometry[] = [];
  const [ax, az] = ll(...SITES.ladiesN), [bx, bz] = ll(...SITES.ladiesS);
  for (let i = 0; i < 7; i++) {
    const u = (i + 0.5) / 7, x = lerp(ax, bx, u) + 8, z = lerp(az, bz, u), gy = groundY(x, z) - 1;
    parts.push(rb(17, 13, 7.6, 0.4, LADIES[i], x, gy, z));
    parts.push(rb(2, 8, 4.4, 0.3, LADIES[i], x - 9, gy + 3, z - 1));
    parts.push(rb(18, 0.8, 8.2, 0.3, 0xfff8ee, x, gy + 13, z), rb(2.4, 0.5, 4.8, 0.2, 0xfff8ee, x - 9.2, gy + 11, z - 1));
    parts.push(place(tint(new THREE.CylinderGeometry(4.4, 4.4, 17, 3, 1).rotateZ(Math.PI / 2), [0x5a5a62, 0x8a5a4a][i % 2]), x, gy + 15.2, z, 0, 0, 0, 1, 0.85, 1));
    parts.push(box(0.5, 3, 2, 0x4a3a3a, x - 8.6, gy, z + 2.4));
  }
  group.add(merged(parts, vc({ roughness: 0.8 }), { cast: false, receive: false }));
}
