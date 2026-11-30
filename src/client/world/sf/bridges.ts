// The two bridges in the view, connected end to end: the Golden Gate (bigger than life, COMPOSE.bridge,
// but at its true place) with its deck running anchorage to anchorage, the main cables over both
// towers down to concrete anchorages on land, and approach viaducts that come down to meet the
// ground at the toll plaza end and through the Marin headlands; and the Bay Bridge's west span, one
// continuous deck from the SoMa approach over both suspension spans and the center anchorage to Yerba
// Buena Island. Every pier stands on the terrain.

import * as THREE from 'three';
import { box, lerp, vc } from '../util';
import { COMPOSE, SEA, groundY, isWater, ll } from './geo';
import { GG_RED, suspensionSpan } from './landmarks';
import type { Glow } from './realcity';

// Golden Gate: its towers (main span 1280 m); the anchorages are 343 m beyond each
const GG_S: [number, number] = [37.81450, -122.47740], GG_N: [number, number] = [37.82560, -122.47930];
const GG_SIDE = 343;
// Bay Bridge: the west span's deck line, from the SF approach to the Yerba Buena tunnel
const BB_A: [number, number] = [37.78650, -122.39040], BB_B: [number, number] = [37.80810, -122.36730];

type NightList = { mat: THREE.Material & { emissiveIntensity: number }; max: number }[];

// a beam of road (width w, thickness h) from a to b, with its top at the given heights
function roadSeg(a: THREE.Vector3, b: THREE.Vector3, w: number, h: number, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const L = a.distanceTo(b);
  const g = new THREE.BoxGeometry(w, h, L + 0.6).translate(0, -h / 2, 0);
  const dir = b.clone().sub(a).normalize();
  const yaw = Math.atan2(dir.x, dir.z), pitch = -Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
  g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const mergeInto = (parts: THREE.BufferGeometry[], color = 0xffffff) => {
  const m = new THREE.Mesh(mergeAll(parts), vc({ roughness: 0.7 }));
  m.userData.noOutline = true; void color;
  return m;
};
function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0; const flat = parts.map((g) => { const ng = g.index ? g.toNonIndexed() : g; n += ng.attributes.position.count; return ng; });
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of flat) {
    pos.set(g.attributes.position.array as Float32Array, o * 3); nrm.set(g.attributes.normal.array as Float32Array, o * 3);
    if (g.attributes.color) col.set(g.attributes.color.array as Float32Array, o * 3); else col.fill(1, o * 3, (o + g.attributes.position.count) * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}
// a pier from the ground (or the sea floor) up to y, w x d, turned to yaw
function pier(x: number, z: number, y: number, w: number, d: number, yaw: number, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const g0 = Math.min(groundY(x, z), SEA) - 4;
  const g = box(w, y - g0, d, color, 0, 0, 0);
  g.rotateY(yaw); g.translate(x, g0, z);
  return g;
}

/**
 * An approach viaduct from `start` (a point at deck height) outward along `dir`, coming down at no more
 * than `grade` until it meets the ground; piers every `every` meters. Returns its pieces.
 */
function approach(start: THREE.Vector3, dir: THREE.Vector3, w: number, color: THREE.ColorRepresentation, grade = 0.07, every = 55, maxLen = 2600): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const yaw = Math.atan2(dir.x, dir.z);
  let prev = start.clone(), since = 0;
  for (let d = 20; d <= maxLen; d += 20) {
    const x = start.x + dir.x * d, z = start.z + dir.z * d;
    const ground = groundY(x, z) + 1.5;
    let y = Math.max(ground, prev.y - grade * 20);
    const landed = y <= ground + 0.01 && !isWater(x, z);
    if (landed) y = ground;
    const p = new THREE.Vector3(x, y, z);
    parts.push(roadSeg(prev, p, w, 4, color));
    since += 20;
    if (!landed && since >= every && y - ground > 3) { parts.push(pier(x, z, y - 4, w * 0.5, 6, yaw, 0xb8402c === color ? 0xa83a28 : 0x9aa0a8)); since = 0; }
    prev = p;
    if (landed) {
      // and a short stretch on the ground, so it visibly runs into the road
      const q = new THREE.Vector3(x + dir.x * 60, groundY(x + dir.x * 60, z + dir.z * 60) + 1.5, z + dir.z * 60);
      parts.push(roadSeg(p, q, w, 2, color));
      break;
    }
  }
  return parts;
}

export interface BridgeBits { bayLights: (Glow | undefined)[]; center: THREE.Vector3 }

export function buildBridges(group: THREE.Group, night: NightList): BridgeBits {
  const B = COMPOSE.bridge;
  // --- the Golden Gate --------------------------------------------------------------------------------
  const [sx, sz] = ll(...GG_S), [nx, nz] = ll(...GG_N);
  const center = new THREE.Vector3((sx + nx) / 2, SEA, (sz + nz) / 2);
  const span = Math.hypot(nx - sx, nz - sz);
  const dir = new THREE.Vector3(nx - sx, 0, nz - sz).normalize(); // south to north
  const holder = new THREE.Group();
  holder.position.copy(center); holder.rotation.y = Math.atan2(dir.x, dir.z);
  holder.scale.set(B * 0.9, B, 1);
  group.add(holder);
  const gg = suspensionSpan({ a: new THREE.Vector3(0, 0, -span / 2), b: new THREE.Vector3(0, 0, span / 2), towerH: SEA + 227, deckY: SEA + 67, color: GG_RED, towerStyle: 'deco', cableR: 4, deckExt: GG_SIDE, anchorExt: GG_SIDE / span });
  gg.position.y = -SEA; // the holder already stands at sea level
  holder.add(gg);
  night.push(...gg.userData.night.map((mat: THREE.MeshStandardMaterial) => ({ mat, max: 0.25 })), { mat: gg.userData.aviation, max: 2.2 });
  // in city units: the deck's top, its width
  const deckTop = SEA + (67 + 3.5) * B, deckW = 27 * 0.9 * B;
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    // the anchorage: a stepped concrete block on the shore holding the cables' ends and the deck's
    const ax = center.x + dir.x * s * (span / 2 + GG_SIDE), az = center.z + dir.z * s * (span / 2 + GG_SIDE);
    const yaw = Math.atan2(dir.x, dir.z);
    parts.push(pier(ax, az, deckTop + 6, deckW + 12, 60, yaw, 0xd8d0c4), pier(ax, az, deckTop - 10, deckW + 24, 80, yaw, 0xc8c0b4));
    // piers under the side span, between tower and anchorage
    for (const f of [0.33, 0.66]) {
      const d = span / 2 + GG_SIDE * f, px = center.x + dir.x * s * d, pz = center.z + dir.z * s * d;
      parts.push(pier(px, pz, deckTop - 14 * B, deckW * 0.7, 10, yaw, 0xa83a28));
    }
    // and the approach viaduct onward, down to the ground (the toll plaza to the south, the headlands to the north)
    const start = new THREE.Vector3(ax + dir.x * s * 30, deckTop, az + dir.z * s * 30);
    parts.push(roadSeg(new THREE.Vector3(ax, deckTop, az), start, deckW, 8, GG_RED));
    parts.push(...approach(start, dir.clone().multiplyScalar(s), deckW, 0xb8402c, 0.1));
  }
  group.add(mergeInto(parts));
  const bayLights: (Glow | undefined)[] = [gg.userData.cableLights, gg.userData.deckLamps];

  // --- the Bay Bridge's west span ---------------------------------------------------------------------
  {
    const [ax, az] = ll(...BB_A), [bx, bz] = ll(...BB_B);
    const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    let t0 = 0; while (t0 < L && !isWater(ax + ux * t0, az + uz * t0)) t0 += 20;
    let t1 = L; while (t1 > t0 && !isWater(ax + ux * t1, az + uz * t1)) t1 -= 20;
    t1 += 40; // onto Yerba Buena's shore
    const P = (f: number) => new THREE.Vector3(ax + ux * lerp(t0, t1, f), 0, az + uz * lerp(t0, t1, f));
    const deckY = SEA + 58, towerH = SEA + 160, top = deckY + 3.5;
    const bridgeParts: THREE.BufferGeometry[] = [];
    for (const [f0, f1] of [[0.12, 0.36], [0.64, 0.88]]) {
      const b = suspensionSpan({ a: P(f0), b: P(f1), towerH, deckY, color: 0xb8bcc0, towerStyle: 'x', cableR: 2.8, noDeck: true, anchorExt: 0.5 });
      group.add(b); night.push(...b.userData.night.map((mat: THREE.MeshStandardMaterial) => ({ mat, max: 0.5 }))); bayLights.push(b.userData.cableLights);
    }
    // one deck the whole way, over the water
    const a0 = P(0), a1 = P(1); a0.y = a1.y = top;
    bridgeParts.push(roadSeg(a0, a1, 30, 7, 0xb8bcc0));
    // the anchorages: at the SF shore, in the middle, and on the island
    for (const f of [0, 0.5, 1]) { const p = P(f); bridgeParts.push(pier(p.x, p.z, top + (f === 0.5 ? 20 : 4), 44, 40, Math.atan2(ux, uz), 0xc8ccd0)); }
    for (const f of [0.06, 0.42, 0.58, 0.94]) { const p = P(f); bridgeParts.push(pier(p.x, p.z, top - 7, 16, 8, Math.atan2(ux, uz), 0x9aa0a8)); }
    // the SoMa approach: from the shore back toward the freeway, coming down to the ground
    bridgeParts.push(...approach(a0, new THREE.Vector3(-ux, 0, -uz), 30, 0xb8bcc0, 0.05, 60, 2400));
    // the tunnel portal on Yerba Buena
    const yb = P(1);
    bridgeParts.push(box(40, 26, 20, 0xd8d0c4, yb.x + ux * 20, Math.min(groundY(yb.x, yb.z), top) - 6, yb.z + uz * 20));
    group.add(mergeInto(bridgeParts));
  }
  return { bayLights, center };
}
