// The rest of the floor: the corner lounge opens onto a big open-plan office of the same tower, with
// pods of desks, background coworkers busy at them (typing in the glow of their monitors, stretching,
// sipping, swivelling), a couple walking the loop to the printer and the kitchen, a stand-up huddle at
// a whiteboard, a glass meeting room, the elevator core, columns, ceiling lights, plants and signage.
// Glass all round the outside, so the city shows past every edge of the floor.
//
// Scenery only: everything here is merged or instanced, and none of it is pickable (the world only
// picks the cooler, the chat coworkers and the skin's `links`).

import * as THREE from 'three';
import { BEAN_COLORS } from '../../features/coworkers/look';
import { box, canvasTexture, cyl, merged, place, rng, tint, vc } from '../util';
import { instanced, mergeGeos, type Inst, type Rng, type Updater } from './kit';
import type { Quality } from '../../../shared/types';
import { RH } from './interior';
import { buildCoffeeRush } from './coffee';

// the floor plate (room space; the lounge is the corner x -6..6, z -4.2..4.2)
export const PLATE = { x0: -6, x1: 30, z0: -4.2, z1: 26 };
const LOUNGE = { x0: -6, x1: 6, z0: -4.2, z1: 4.2 };
const INK = 0x2b2d42;
// plain boxes (same arguments as kit's rounded rb): a hundred and more desks add up
const bx = (w: number, h: number, d: number, _r: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, ry = 0) => box(w, h, d, color, x, y, z, ry);
const FABRIC = [0xbde0fe, 0xffd6a5, 0xcaffbf, 0xffc6ff, 0xa8dadc, 0xf1c0e8];

// pods of four desks: [x, z]
function podCenters() {
  const pods: [number, number][] = [];
  for (const x of [8.9, 13.5, 18.1, 22.7, 27.3]) for (const z of [-1.4, 3.6]) pods.push([x, z]);
  for (const x of [-3.4, 1.2, 5.8, 10.4]) for (const z of [8.4, 12.6]) pods.push([x, z]);
  for (const x of [23.6, 27.6]) for (const z of [8.4, 12.6]) pods.push([x, z]);
  for (const x of [-3.4, 1.2, 5.8, 10.4, 15.0]) for (const z of [20.4, 24.2]) pods.push([x, z]);
  return pods;
}

function carpetTex() {
  return canvasTexture(256, 256, (g, w) => {
    g.fillStyle = '#e9e3d8'; g.fillRect(0, 0, w, w);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      g.fillStyle = (x + y) % 2 ? '#e4ddd0' : '#ece6dc';
      g.fillRect(x * 64 + 1, y * 64 + 1, 62, 62);
    }
    g.fillStyle = 'rgba(120,100,80,0.05)';
    for (let i = 0; i < 1600; i++) g.fillRect(Math.random() * w, Math.random() * w, 1, 1);
  }, { repeat: [(PLATE.x1 - PLATE.x0) / 4, (PLATE.z1 - PLATE.z0) / 4] });
}
function signTex(text: string, bg: string, fg: string) {
  return canvasTexture(512, 128, (g, w, h) => {
    g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, h, 36); g.fill();
    g.fillStyle = fg; g.font = 'bold 64px "Avenir Next", "Helvetica Neue", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  });
}
function boardTex() {
  return canvasTexture(256, 160, (g, w, h) => {
    g.fillStyle = '#fbfbf6'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#457b9d'; g.lineWidth = 3;
    g.strokeRect(14, 14, 70, 40); g.strokeRect(110, 14, 70, 40); g.strokeRect(62, 80, 70, 40);
    g.beginPath(); g.moveTo(84, 34); g.lineTo(110, 34); g.moveTo(145, 54); g.lineTo(110, 80); g.stroke();
    const notes = ['#ffd166', '#f7aef8', '#caffbf', '#bde0fe'];
    for (let i = 0; i < 7; i++) { g.fillStyle = notes[i % 4]; g.fillRect(190 + (i % 2) * 28, 14 + Math.floor(i / 2) * 32, 24, 24); }
    g.strokeStyle = '#e63946'; g.beginPath(); g.moveTo(20, 140); g.bezierCurveTo(60, 100, 120, 150, 170, 120); g.stroke();
  });
}

/** A desk chair or meeting-room seat a background coworker can sit in, facing `face`. */
interface Seat { x: number; z: number; face: number; meeting?: boolean }

/** Who's in at an hour: how full the floor is, and whether the huddle, the meeting and the sleeper are on. */
export interface Staffing { share: number; huddle: boolean; meeting: boolean; walkers: number; overtime: number; sleeper: boolean; label: string; coffee: number }

/**
 * How full the floor is at `hour` (0–24): a full house nine to five, thinning either side, a couple
 * of people working late at night, and in the small hours one of them asleep on a cot by their desk.
 */
export function staffing(hour: number): Staffing {
  const h = ((hour % 24) + 24) % 24;
  // the morning: the floor fills from seven, and the espresso bar has a line until ten
  if (h >= 7 && h < 8) return { share: 0.3, huddle: false, meeting: false, walkers: 1, overtime: 0, sleeper: false, label: 'arriving, coffee rush', coffee: 6 };
  if (h >= 8 && h < 9) return { share: 0.6, huddle: false, meeting: true, walkers: 2, overtime: 0, sleeper: false, label: 'filling up, coffee rush', coffee: 10 };
  if (h >= 9 && h < 10) return { share: 0.9, huddle: true, meeting: true, walkers: 2, overtime: 0, sleeper: false, label: 'busy, coffee rush', coffee: 6 };
  if (h >= 10 && h < 17) return { share: 0.95, huddle: true, meeting: true, walkers: 3, overtime: 0, sleeper: false, label: 'busy', coffee: 0 };
  if (h >= 17 && h < 18.5) return { share: 0.5, huddle: false, meeting: false, walkers: 2, overtime: 0, sleeper: false, label: 'heading home', coffee: 0 };
  if (h >= 18.5 && h < 20.5) return { share: 0, huddle: false, meeting: false, walkers: 1, overtime: 6, sleeper: false, label: 'quiet', coffee: 0 };
  if (h >= 1 && h < 5.5) return { share: 0, huddle: false, meeting: false, walkers: 0, overtime: 2, sleeper: true, label: 'nearly empty', coffee: 0 };
  return { share: 0, huddle: false, meeting: false, walkers: 0, overtime: 2, sleeper: false, label: 'nearly empty', coffee: 0 };
}

export function buildOpenPlan(group: THREE.Group, updaters: Updater[], quality: Quality, r0: Rng, { hour = 13 }: { hour?: number } = {}) {
  const shift = staffing(hour);
  const r = rng(4040);
  void r0;
  const low = quality === 'low';
  const S: THREE.BufferGeometry[] = [], G: THREE.BufferGeometry[] = [], screens: THREE.BufferGeometry[] = [], panels: THREE.BufferGeometry[] = [];

  // --- floor, ceiling, glass ----------------------------------------------------------------------
  const carpet = new THREE.MeshStandardMaterial({ map: carpetTex(), roughness: 1 });
  const floorParts = [[LOUNGE.x1, PLATE.x1, PLATE.z0, PLATE.z1], [PLATE.x0, LOUNGE.x1, LOUNGE.z1, PLATE.z1]];
  for (const [x0, x1, z0, z1] of floorParts) {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const uv = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) - PLATE.x0) / (PLATE.x1 - PLATE.x0), (p.getZ(i) - PLATE.z0) / (PLATE.z1 - PLATE.z0));
    const m = new THREE.Mesh(g, carpet); m.receiveShadow = true; group.add(m);
    const c = new THREE.PlaneGeometry(x1 - x0, z1 - z0); c.rotateX(Math.PI / 2); c.translate((x0 + x1) / 2, RH, (z0 + z1) / 2);
    S.push(tint(c, 0xf6f1e8));
  }
  // ceiling light panels in a grid over the work area
  for (let x = 8; x < PLATE.x1 - 1; x += 3.6) for (let z = -2.6; z < PLATE.z1 - 1; z += 3.6) {
    if (x < LOUNGE.x1 + 0.5 && z < LOUNGE.z1 + 0.5) continue;
    panels.push(place(new THREE.BoxGeometry(1.2, 0.04, 0.6), x, RH - 0.03, z));
  }
  for (let x = -4.4; x < LOUNGE.x1; x += 3.6) for (let z = 6.2; z < PLATE.z1 - 1; z += 3.6) panels.push(place(new THREE.BoxGeometry(1.2, 0.04, 0.6), x, RH - 0.03, z));

  // exterior glass on the new sides, ink mullions and sills
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xd6f1ff, transparent: true, opacity: 0.08, roughness: 0.02, metalness: 0, depthWrite: false });
  const glassRuns = [
    [LOUNGE.x1, PLATE.z0, PLATE.x1, PLATE.z0], // front, past the lounge
    [PLATE.x1, PLATE.z0, PLATE.x1, PLATE.z1], // east
    [PLATE.x1, PLATE.z1, PLATE.x0, PLATE.z1], // back
    [PLATE.x0, PLATE.z1, PLATE.x0, LOUNGE.z1], // west, behind the reading nook
  ];
  for (const [ax, az, ex, ez] of glassRuns) {
    const L = Math.hypot(ex - ax, ez - az), ry = Math.atan2(ex - ax, ez - az) - Math.PI / 2;
    const gp = new THREE.Mesh(new THREE.PlaneGeometry(L, RH), glassMat);
    gp.position.set((ax + ex) / 2, RH / 2, (az + ez) / 2); gp.rotation.y = ry; group.add(gp);
    const n = Math.round(L / 1.5);
    for (let i = 0; i <= n; i++) { const u = i / n; G.push(bx(0.08, RH, 0.08, 0.02, INK, ax + (ex - ax) * u, 0, az + (ez - az) * u)); }
    G.push(place(tint(new THREE.BoxGeometry(L, 0.1, 0.16), INK), (ax + ex) / 2, 0.05, (az + ez) / 2, 0, ry, 0));
    G.push(place(tint(new THREE.BoxGeometry(L, 0.08, 0.1), INK), (ax + ex) / 2, RH - 0.3, (az + ez) / 2, 0, ry, 0));
  }

  // --- the core: elevators and restrooms, with the floor number --------------------------------------
  const core = { x0: 13, x1: 20, z0: 9, z1: 16 };
  S.push(bx(core.x1 - core.x0, RH, core.z1 - core.z0, 0.15, 0xf1e6d2, (core.x0 + core.x1) / 2, 0, (core.z0 + core.z1) / 2));
  S.push(bx(core.x1 - core.x0 + 0.04, 1.0, core.z1 - core.z0 + 0.04, 0.05, 0x9cc5ae, (core.x0 + core.x1) / 2, 0, (core.z0 + core.z1) / 2));
  for (const s of [-1, 1]) for (const dx of [-1.6, 1.6]) {
    const z = s < 0 ? core.z0 - 0.02 : core.z1 + 0.02, x = (core.x0 + core.x1) / 2 + dx;
    if (s > 0) continue; // the kitchen is on the north face
    S.push(bx(1.3, 2.3, 0.06, 0.03, 0xc8ccd0, x, 0, z), bx(0.04, 2.3, 0.07, 0.01, INK, x, 0, z));
    S.push(bx(1.6, 0.12, 0.08, 0.03, 0xe9c46a, x, 2.42, z));
  }
  const signs: THREE.Mesh[] = [];
  const sign = (text: string, bg: string, fg: string, x: number, y: number, z: number, ry: number, w = 1.6) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshStandardMaterial({ map: signTex(text, bg, fg), roughness: 1 }));
    m.position.set(x, y, z); m.rotation.y = ry; group.add(m); signs.push(m);
  };
  sign('Floor 40', '#3d405b', '#fff6ea', (core.x0 + core.x1) / 2, 2.85, core.z0 - 0.04, Math.PI, 2.2);
  sign('Restrooms', '#fff6ea', '#3d405b', core.x0 - 0.04, 2.3, 12.5, -Math.PI / 2, 1.4);

  // kitchen counter on the core's north face: cabinets, a fridge, a fruit bowl
  {
    const z = core.z1 + 0.35;
    S.push(bx(5.2, 0.9, 0.62, 0.04, 0x8ecae6, 16.2, 0, z), bx(5.3, 0.05, 0.68, 0.02, 0xfff6ea, 16.2, 0.9, z - 0.02));
    S.push(bx(0.9, 2.0, 0.7, 0.08, 0xfff8ee, 19.3, 0, z));
    S.push(cyl(0.18, 0.12, 0.1, 0xe0b487, 15.2, 0.95, z, 14));
    for (let i = 0; i < 5; i++) S.push(place(tint(new THREE.SphereGeometry(0.06, 8, 6), [0xef476f, 0xffd166, 0x90be6d][i % 3]), 15.2 + Math.cos(i * 1.3) * 0.08, 1.06, z + Math.sin(i * 1.3) * 0.08));
    S.push(bx(0.4, 0.4, 0.36, 0.06, 0x3d405b, 17.2, 0.95, z), bx(0.3, 0.06, 0.2, 0.02, 0xc8ccd0, 17.2, 1.35, z));
    sign('Kitchen', '#ffd166', '#3d405b', 16.2, 2.6, core.z1 + 0.04, 0, 1.4);
  }

  // columns
  for (const [x, z] of [[11.2, 1.1], [20.4, 1.1], [11.2, 17.2], [20.4, 17.2], [-1.0, 16.4], [25.6, 16.4]]) {
    S.push(cyl(0.34, 0.34, RH, 0xf6efe4, x, 0, z, 20), cyl(0.42, 0.42, 0.12, 0xd8c8b0, x, 0, z, 20));
  }

  // --- pods of desks with low fabric partitions, monitors and chairs ----------------------------
  const seats: Seat[] = [];
  for (const [px, pz] of podCenters()) {
    const fab = r.pick(FABRIC);
    // a zone rug under each pair of pods
    S.push(box(3.4, 0.012, 3.5, new THREE.Color(fab).lerp(new THREE.Color(0xffffff), 0.45).getHex(), px, 0.003, pz));
    S.push(bx(2.9, 1.15, 0.06, 0.03, fab, px, 0, pz), bx(2.94, 0.05, 0.1, 0.02, 0xfff6ea, px, 1.15, pz));
    for (const sx of [-1, 1]) S.push(bx(0.06, 1.0, 1.6, 0.03, fab, px + sx * 1.47, 0, pz));
    for (const side of [-1, 1]) for (const sx of [-0.72, 0.72]) {
      const dx = px + sx, dz = pz + side * 0.42;
      S.push(bx(1.36, 0.04, 0.72, 0.02, 0xfff8ee, dx, 0.72, dz));
      S.push(box(0.05, 0.72, 0.6, 0x3d405b, dx - 0.62, 0, dz), box(0.05, 0.72, 0.6, 0x3d405b, dx + 0.62, 0, dz));
      // monitor facing the sitter (who sits on the open side)
      const mz = pz + side * 0.16;
      G.push(bx(0.56, 0.36, 0.04, 0.02, INK, dx, 0.88, mz), box(0.04, 0.14, 0.04, INK, dx, 0.76, mz), box(0.2, 0.01, 0.14, INK, dx, 0.76, mz));
      screens.push(place(new THREE.PlaneGeometry(0.5, 0.3), dx, 1.06, mz + side * 0.025, 0, side > 0 ? 0 : Math.PI, 0));
      S.push(bx(0.4, 0.02, 0.14, 0.01, 0xf4efe2, dx, 0.74, dz + side * 0.05));
      if (r() < 0.5) S.push(cyl(0.035, 0.03, 0.09, r.pick([0xef476f, 0xfff6ea, 0x8ecae6, 0xffd166]), dx + 0.45, 0.74, dz + side * 0.1, 10));
      if (r() < 0.25) S.push(cyl(0.05, 0.04, 0.08, 0xe76f51, dx - 0.5, 0.74, dz, 10), place(tint(new THREE.SphereGeometry(0.07, 6, 4), 0x5fb760), dx - 0.5, 0.86, dz));
      // chair
      const cz = pz + side * 1.12, chair = r.pick([0xff8a5b, 0x5bc0eb, 0x9bc53d, 0xb388eb, 0xffb400, 0xf7aef8]);
      S.push(bx(0.5, 0.1, 0.48, 0.05, chair, dx, 0.42, cz), bx(0.48, 0.5, 0.08, 0.04, chair, dx, 0.52, cz + side * 0.24));
      S.push(cyl(0.03, 0.03, 0.4, INK, dx, 0.03, cz, 6), cyl(0.26, 0.26, 0.03, INK, dx, 0, cz, 10));
      seats.push({ x: dx, z: cz, face: side > 0 ? Math.PI : 0 });
    }
    // a little team pennant on the partition
    if (r() < 0.6) S.push(place(tint(new THREE.ConeGeometry(0.12, 0.34, 3), r.pick([0xe63946, 0x457b9d, 0xffd166, 0x2a9d8f])), px + 1.3, 1.32, pz, 0, 0, Math.PI / 2));
  }

  // --- the glass meeting room, a whiteboard and the printers ---------------------------------------
  const MR = { x0: 23, x1: PLATE.x1, z0: 18, z1: PLATE.z1 };
  {
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xe6f6ff, transparent: true, opacity: 0.12, roughness: 0.05, depthWrite: false });
    const wA = new THREE.Mesh(new THREE.PlaneGeometry(MR.z1 - MR.z0, RH), glass); wA.position.set(MR.x0, RH / 2, (MR.z0 + MR.z1) / 2); wA.rotation.y = Math.PI / 2; group.add(wA);
    const wB = new THREE.Mesh(new THREE.PlaneGeometry(MR.x1 - MR.x0, RH), glass); wB.position.set((MR.x0 + MR.x1) / 2, RH / 2, MR.z0); group.add(wB);
    for (let z = MR.z0; z <= MR.z1; z += 2) G.push(bx(0.06, RH, 0.06, 0.02, INK, MR.x0, 0, z));
    for (let x = MR.x0; x <= MR.x1; x += 2) G.push(bx(0.06, RH, 0.06, 0.02, INK, x, 0, MR.z0));
    // a frosted band so you can tell it's glass
    G.push(box(0.02, 0.3, MR.z1 - MR.z0, 0xffffff, MR.x0, 1.2, (MR.z0 + MR.z1) / 2), box(MR.x1 - MR.x0, 0.3, 0.02, 0xffffff, (MR.x0 + MR.x1) / 2, 1.2, MR.z0));
    S.push(box(MR.x1 - MR.x0, 0.012, MR.z1 - MR.z0, 0xd8c8f0, (MR.x0 + MR.x1) / 2, 0.003, (MR.z0 + MR.z1) / 2));
    const cx = (MR.x0 + MR.x1) / 2, cz = (MR.z0 + MR.z1) / 2;
    S.push(bx(4.2, 0.06, 1.8, 0.3, 0xc98b5a, cx, 0.74, cz), cyl(0.12, 0.2, 0.74, INK, cx - 1.2, 0, cz, 10), cyl(0.12, 0.2, 0.74, INK, cx + 1.2, 0, cz, 10));
    for (const s of [-1, 1]) for (const dx of [-1.4, 0, 1.4]) { const chair = 0x5b8def; S.push(bx(0.5, 0.1, 0.48, 0.05, chair, cx + dx, 0.42, cz + s * 1.3), bx(0.48, 0.5, 0.08, 0.04, chair, cx + dx, 0.52, cz + s * 1.55)); if (dx !== 0 || s < 0) seats.push({ x: cx + dx, z: cz + s * 1.3, face: s > 0 ? Math.PI : 0, meeting: true }); }
    G.push(bx(2.4, 1.4, 0.06, 0.04, INK, cx, 1.0, MR.z1 - 0.15));
    screens.push(place(new THREE.PlaneGeometry(2.2, 1.2), cx, 1.7, MR.z1 - 0.19, 0, Math.PI, 0));
    sign('Golden Gate room', '#5b8def', '#fff6ea', cx, 2.75, MR.z0 - 0.04, Math.PI, 2.4);
  }
  // whiteboard on wheels, where the stand-up happens
  const huddle = { x: 19.4, z: 21.4 };
  {
    const wx = 21.9, wz = 21.4;
    S.push(bx(0.08, 1.2, 2.2, 0.04, 0xd8dfe6, wx, 0.7, wz), box(0.06, 0.7, 0.06, INK, wx, 0, wz - 1), box(0.06, 0.7, 0.06, INK, wx, 0, wz + 1));
    const b = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.05), new THREE.MeshStandardMaterial({ map: boardTex(), roughness: 1 }));
    b.position.set(wx - 0.05, 1.3, wz); b.rotation.y = -Math.PI / 2; group.add(b); signs.push(b);
  }
  for (const [x, z] of [[21.6, 6.0], [6.8, 16.6]]) {
    S.push(bx(0.8, 0.9, 0.6, 0.06, 0xe8e4dc, x, 0, z), bx(0.7, 0.14, 0.5, 0.04, 0x3d405b, x, 0.9, z), bx(0.5, 0.02, 0.36, 0.01, 0xffffff, x, 1.04, z));
  }
  // plants along the glass and by the core
  const plant = (x: number, z: number, s: number) => {
    S.push(cyl(0.26 * s, 0.2 * s, 0.5 * s, r.pick([0xe76f51, 0xf2e8dc, 0x8ecae6]), x, 0, z, 14));
    for (let k = 0; k < 9; k++) { const a = r() * 6.28, d = r.range(0.05, 0.3) * s; S.push(place(tint(new THREE.SphereGeometry(0.22 * s, 7, 5), r.pick([0x5fb760, 0x3f8f45, 0x6fae5a])), x + Math.cos(a) * d, (0.6 + r() * 0.7) * s, z + Math.sin(a) * d, 0, a, 0, 1, 0.6, 1.3)); }
  };
  for (const [x, z] of [[7, -3.6], [29.2, -3.6], [29.2, 6.8], [29.2, 16.6], [-5.3, 25.2], [8, 25.3], [12.4, 16.4], [20.8, 9.2], [-5.3, 16.4], [-5.3, 6.4]]) plant(x, z, r.range(0.9, 1.2));

  // --- the crowd: bean coworkers at their desks ------------------------------------------------------
  const beanParts = [
    tint(new THREE.CapsuleGeometry(0.2, 0.22, 4, 12).translate(0, 0.31, 0), 0xffffff),
    tint(new THREE.SphereGeometry(0.032, 6, 4).translate(-0.07, 0.4, 0.18), 0x2b2d42),
    tint(new THREE.SphereGeometry(0.032, 6, 4).translate(0.07, 0.4, 0.18), 0x2b2d42),
    tint(new THREE.TorusGeometry(0.2, 0.02, 4, 12, Math.PI).translate(0, 0.42, 0).rotateZ(0), 0x2b2d42),
    tint(new THREE.SphereGeometry(0.05, 6, 4).translate(0.2, 0.42, 0), 0x2b2d42), tint(new THREE.SphereGeometry(0.05, 6, 4).translate(-0.2, 0.42, 0), 0x2b2d42),
    tint(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 4).translate(0, 0.58, 0), 0x2b2d42), tint(new THREE.SphereGeometry(0.035, 6, 4).translate(0, 0.66, 0), 0xffffff),
  ];
  const beanGeo = mergeGeos(beanParts);
  // how many are in follows the hour: the whole floor nine to five, a few overtimers at night
  const full = low ? 36 : quality === 'high' ? 120 : 90;
  const want = shift.share ? Math.round(full * shift.share) : shift.overtime;
  const sitters: (Seat & { col: string; ph: number; rate: number })[] = [];
  const order = seats.map((s): [Seat, number] => [s, r()]).sort((a, b) => a[1] - b[1]).map(([s]) => s);
  for (const s of order) {
    if (sitters.length >= want) break;
    if (s.meeting && !shift.meeting) continue;
    if (r() < 0.85 || s.meeting) sitters.push({ ...s, col: r.pick(BEAN_COLORS), ph: r() * 100, rate: r.range(0.7, 1.3) });
  }
  // the small hours: someone on a cot beside their desk, fast asleep
  const sleeper = shift.sleeper ? order.find((s) => !s.meeting && !sitters.some((b) => b.x === s.x && b.z === s.z)) : null;
  if (sleeper) {
    const side = Math.sin(sleeper.face) || 1, cx = sleeper.x + 0.95, cz = sleeper.z;
    S.push(bx(0.62, 0.05, 1.7, 0.02, 0x3d405b, cx, 0.22, cz), bx(0.56, 0.08, 1.62, 0.04, 0x8ecae6, cx, 0.27, cz), bx(0.34, 0.07, 0.24, 0.03, 0xfffaf0, cx, 0.35, cz - 0.62));
    for (const [dx, dz] of [[-0.27, -0.78], [0.27, -0.78], [-0.27, 0.78], [0.27, 0.78]] as [number, number][]) S.push(cyl(0.015, 0.015, 0.22, 0x3d405b, cx + dx, 0, cz + dz, 4));
    S.push(bx(0.6, 0.06, 0.95, 0.03, r.pick([0xef476f, 0xffd166, 0xb388eb]), cx, 0.36, cz + 0.22));
    void side;
    const zz = new THREE.Sprite(new THREE.SpriteMaterial({ map: zzzTexture(), transparent: true, depthWrite: false }));
    zz.position.set(cx, 0.9, cz - 0.4); zz.scale.set(0.5, 0.5, 1);
    zz.userData.noOutline = true;
    group.add(zz);
    updaters.push((dt, t) => { const k = (t * 0.35) % 1; zz.position.y = 0.75 + k * 0.45; zz.material.opacity = Math.sin(k * Math.PI); });
  }
  // the morning coffee rush: people from the nearest pods, going for a coffee and back to their desks
  const taken = (s: Seat) => s.meeting || sitters.some((b) => b.x === s.x && b.z === s.z) || s === sleeper;
  const coffee = shift.coffee ? buildCoffeeRush(group, updaters, beanGeo, order.filter((s) => !taken(s)), Math.round(shift.coffee * (low ? 0.5 : quality === 'high' ? 1.2 : 1)), r) : 0;
  const standers: { x: number; z: number; face: number; col: string; ph: number }[] = [];
  for (let i = 0; i < (shift.huddle ? 4 : 0); i++) { const a = i / 4 * Math.PI * 2 + 0.4; standers.push({ x: huddle.x + Math.cos(a) * 0.95, z: huddle.z + Math.sin(a) * 0.95, face: Math.atan2(-Math.cos(a), -Math.sin(a)), col: r.pick(BEAN_COLORS), ph: r() * 10 }); }
  // walkers: round the core, to the printer, to the kitchen and back
  const loops = ([
    [[12.4, 6.0], [21.8, 6.0], [21.8, 17.6], [12.4, 17.6]],
    [[3.0, 6.0], [12.4, 6.0], [12.4, 17.6], [16.2, 17.6]],
    [[8.0, 0.9], [26.0, 0.9], [26.0, 6.2], [8.0, 6.2]],
  ] as [number, number][][]).slice(0, Math.min(shift.walkers, low ? 1 : 3)).map((pts) => {
    const lens = [0];
    for (let k = 1; k <= pts.length; k++) { const a = pts[k - 1], b = pts[k % pts.length]; lens.push(lens[k - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    return { pts, lens, len: lens.at(-1)!, col: r.pick(BEAN_COLORS), ph: r() * 60, sp: r.range(0.9, 1.2) };
  });
  const N = sitters.length + standers.length + loops.length + (sleeper ? 1 : 0);
  const beanMat = vc({ roughness: 0.6 });
  const beans = instanced(beanGeo, beanMat, Array.from({ length: N }, (_, i): Inst => [0, 0, 0, 0, 1, 1, 1, (sitters[i] || standers[i - sitters.length] || loops[i - sitters.length - standers.length] || { col: 0xffd166 }).col]));
  beans.castShadow = false;
  group.add(beans);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), s = new THREE.Vector3();
  const set = (i: number, x: number, y: number, z: number, ry: number, sx = 1, sy = 1, tilt = 0) => { m.compose(p.set(x, y, z), q.setFromEuler(e.set(tilt, ry, 0)), s.set(sx, sy, sx)); beans.setMatrixAt(i, m); };
  let acc = 0;
  updaters.push((dt, t) => {
    // the crowd only needs a few updates a second
    acc += dt; if (acc < 1 / 15) return; acc = 0;
    sitters.forEach((b, i) => {
      const k = (t * 0.07 * b.rate + b.ph) % 10; // what they're up to, in a slow cycle
      let y = 0.48, sy = 1, ry = b.face, tilt = 0.06;
      if (b.meeting) { ry += Math.sin(t * 0.4 + b.ph) * 0.3; tilt = 0; }
      else if (k < 6.5) y += Math.abs(Math.sin(t * 9 * b.rate + b.ph)) * 0.008; // typing
      else if (k < 7.2) { const u = (k - 6.5) / 0.7; sy = 1 + Math.sin(u * Math.PI) * 0.18; tilt = -0.2 * Math.sin(u * Math.PI); } // a big stretch
      else if (k < 8.6) ry += Math.sin((k - 7.2) * 4.5) * 0.9; // swivel
      else { tilt = 0.02 - Math.sin((k - 8.6) / 1.4 * Math.PI) * 0.25; } // lean back with a sip
      set(i, b.x, y, b.z, ry, 1, sy, tilt);
    });
    standers.forEach((b, j) => set(sitters.length + j, b.x, Math.abs(Math.sin(t * 2.4 + b.ph)) * 0.03, b.z, b.face + Math.sin(t * 0.5 + b.ph) * 0.2, 1.05, 1.05));
    loops.forEach((L, j) => {
      const u = ((t * 0.9 * L.sp + L.ph) % L.len + L.len) % L.len;
      let k = 1; while (k < L.lens.length - 1 && L.lens[k] < u) k++;
      const a = L.pts[k - 1], b = L.pts[k % L.pts.length], f = (u - L.lens[k - 1]) / ((L.lens[k] - L.lens[k - 1]) || 1);
      const x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
      set(sitters.length + standers.length + j, x, Math.abs(Math.sin(t * 7 + L.ph)) * 0.05, z, Math.atan2(b[0] - a[0], b[1] - a[1]), 1.05, 1.05);
    });
    // the sleeper lies on the cot, breathing slowly
    if (sleeper) set(N - 1, sleeper.x + 0.95, 0.55 + Math.sin(t * 0.9) * 0.008, sleeper.z + 0.12, 0, 1, 1 + Math.sin(t * 0.9) * 0.03, -Math.PI / 2); // head on the pillow
    beans.instanceMatrix.needsUpdate = true;
  });

  // --- merge -----------------------------------------------------------------------------------------
  const staticMat = vc({ roughness: 0.8 });
  const statics = merged(S, staticMat);
  statics.castShadow = false; statics.receiveShadow = true;
  group.add(statics, merged(G, vc({ roughness: 0.35, metalness: 0.15 }), { cast: false, receive: false }));
  const screenMat = new THREE.MeshStandardMaterial({ color: 0xbfe3ff, emissive: 0xa8d8ff, emissiveIntensity: 0.8, roughness: 0.4 });
  group.add(new THREE.Mesh(mergeGeos(screens.map((g) => tint(g, 0xffffff))), screenMat));
  const panelMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, emissive: 0xfff2d8, emissiveIntensity: 0.9, roughness: 0.5 });
  group.add(new THREE.Mesh(mergeGeos(panels.map((g) => tint(g, 0xffffff))), panelMat));
  for (const sm of signs) sm.userData.noOutline = true;
  return { staticMat, screenMat, panelMat, carpet, sleeperAt: sleeper ? { x: sleeper.x + 0.95, z: sleeper.z } : null, staffing: shift, headcount: sitters.length + standers.length + loops.length + coffee + (sleeper ? 1 : 0), coffee };
}

/** A floating "z Z z" for whoever's asleep. */
function zzzTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.font = '900 44px Nunito, ui-rounded, sans-serif';
  g.lineWidth = 6; g.strokeStyle = '#2b2d42'; g.fillStyle = '#fffaf3';
  for (const [t, x, y, sz] of [['z', 20, 110, 30], ['Z', 52, 78, 44], ['z', 92, 46, 30]] as [string, number, number, number][]) { g.font = `900 ${sz}px Nunito, ui-rounded, sans-serif`; g.strokeText(t, x, y); g.fillText(t, x, y); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
