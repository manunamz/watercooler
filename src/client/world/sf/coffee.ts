// The morning coffee rush (7 to 10): background coworkers leave their desks, walk into the lounge
// through the opening by the bookshelf, queue at the espresso bar, wait their turn at the machine,
// and carry a cup back to their desk, where they sit and work until the next round.
//
// The routes keep well behind the player and away from the coworkers round the cooler: in along the
// lounge's east side, a line along the bar behind the player's back, and out between the stools and
// the counter. They're scenery: instanced, never picked, no bubbles.

import * as THREE from 'three';
import { BEAN_COLORS } from '../../features/coworkers/look';
import { tint, vc } from '../util';
import { instanced, type Inst, type Rng, type Updater } from './kit';

export interface CoffeeSeat { x: number; z: number; face: number }
type P = [number, number];

// the bar: where you stand to be served, and the line's slots behind it (east, along the bar)
const SERVE: P = [-1.35, 2.95];
const SLOTS: P[] = [[0.15, 2.85], [0.9, 2.85], [1.65, 2.85], [2.4, 2.85], [3.1, 2.75], [3.7, 2.4]];
// into the lounge past the bookshelf partition, and the way out behind the stools
const ENTRY: P[] = [[7.0, 1.7], [5.6, 0.2], [4.4, 1.2], [3.7, 2.4]];
const EXIT: P[] = [[-1.35, 3.38], [0.6, 3.38], [4.1, 3.38], [4.6, 2.2], [5.6, 0.2], [7.0, 1.7]];
const AISLE_Z = 1.7; // the aisle between the front rows of pods, clear of the columns

type Phase = 'desk' | 'in' | 'queue' | 'serve' | 'out';
interface Walker { seat: CoffeeSeat; col: string; phase: Phase; timer: number; path: P[]; lens: number[]; u: number; sp: number; x: number; z: number; ry: number; cup: boolean }

function route(points: P[]): { path: P[]; lens: number[] } {
  const lens = [0];
  for (let k = 1; k < points.length; k++) lens.push(lens[k - 1] + Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]));
  return { path: points, lens };
}
function along(w: Walker): [number, number, number] {
  const { path, lens } = w; const L = lens[lens.length - 1];
  const u = Math.min(w.u, L);
  let k = 1; while (k < lens.length - 1 && lens[k] < u) k++;
  const a = path[k - 1], b = path[k], f = (u - lens[k - 1]) / ((lens[k] - lens[k - 1]) || 1);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2(b[0] - a[0], b[1] - a[1])];
}

/** `count` coffee-runners, each with a desk of their own from `seats`. Returns how many it placed. */
export function buildCoffeeRush(group: THREE.Group, updaters: Updater[], beanGeo: THREE.BufferGeometry, seats: CoffeeSeat[], count: number, r: Rng): number {
  const runners: Walker[] = seats.filter((s) => s.x > 6.5 && s.z < 5.5).slice(0, count).map((seat, i) => ({
    seat, col: r.pick(BEAN_COLORS), phase: 'desk' as Phase, timer: 4 + i * 6 + r() * 4, path: [], lens: [0], u: 0, sp: r.range(1.0, 1.3), x: seat.x, z: seat.z, ry: seat.face, cup: false,
  }));
  if (!runners.length) return 0;
  const beans = instanced(beanGeo, vc({ roughness: 0.6 }), runners.map((w): Inst => [w.x, 0.48, w.z, w.ry, 1, 1, 1, w.col]));
  const cupGeo = tint(new THREE.CylinderGeometry(0.045, 0.035, 0.11, 10).translate(0, 0.055, 0), 0xfff6ea);
  const cups = instanced(cupGeo, vc({ roughness: 0.6 }), runners.map((): Inst => [0, -10, 0, 0, 1, 1, 1, [0xfff6ea, 0xffd6a5, 0xbde0fe, 0xef476f][Math.floor(r() * 4)]]));
  beans.userData.noOutline = cups.userData.noOutline = true;
  group.add(beans, cups);
  const queue: Walker[] = [];
  let serving: Walker | null = null;
  // the rush is already on when you arrive: a few in line, one at the machine, a couple heading back
  runners.forEach((w, i) => {
    if (i < 3) { const sl = SLOTS[i]; Object.assign(w, { phase: 'queue', x: sl[0], z: sl[1], ry: Math.atan2(SERVE[0] - sl[0], SERVE[1] - sl[1]) }); queue.push(w); }
    else if (i === 3) { Object.assign(w, { phase: 'serve', x: SERVE[0], z: SERVE[1], ry: 0, timer: 3 }); serving = w; }
    else if (i < 6) { Object.assign(w, route([...EXIT, [w.seat.x, AISLE_Z], [w.seat.x, w.seat.z]]), { phase: 'out', u: 3 + (i - 4) * 9, cup: true }); [w.x, w.z, w.ry] = along(w); }
  });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), s = new THREE.Vector3(1.05, 1.05, 1.05);
  const toward = (w: Walker, tx: number, tz: number, dt: number) => {
    const dx = tx - w.x, dz = tz - w.z, d = Math.hypot(dx, dz);
    if (d > 0.02) { const k = Math.min(1, (w.sp * dt) / d); w.x += dx * k; w.z += dz * k; w.ry = Math.atan2(dx, dz); }
    return d;
  };
  let acc = 0;
  updaters.push((dt0, t) => {
    acc += dt0; if (acc < 1 / 20) return;
    const dt = Math.min(acc, 0.25); acc = 0;
    for (const w of runners) {
      if (w.phase === 'desk') {
        w.x = w.seat.x; w.z = w.seat.z; w.ry = w.seat.face;
        w.timer -= dt;
        if (w.timer <= 0) {
          // off for a coffee: out along the aisle to the lounge
          Object.assign(w, route([[w.seat.x, w.seat.z], [w.seat.x, AISLE_Z], ...ENTRY]), { phase: 'in', u: 0, cup: false });
        }
      } else if (w.phase === 'in') {
        w.u += w.sp * dt; [w.x, w.z, w.ry] = along(w);
        if (w.u >= w.lens[w.lens.length - 1]) { w.phase = 'queue'; queue.push(w); }
      } else if (w.phase === 'queue') {
        const k = queue.indexOf(w);
        const slot = SLOTS[Math.min(k, SLOTS.length - 1)];
        toward(w, slot[0], slot[1], dt);
        if (k === 0 && !serving) {
          // step up between the stools to the machine
          const dd = toward(w, SERVE[0], SERVE[1], 0);
          if (dd >= 0) { queue.shift(); serving = w; w.phase = 'serve'; w.timer = 4.5 + Math.random() * 2; }
        } else if (Math.hypot(slot[0] - w.x, slot[1] - w.z) < 0.03) w.ry = Math.atan2(SERVE[0] - w.x, SERVE[1] - w.z); // looking up the line
      } else if (w.phase === 'serve') {
        const d = toward(w, SERVE[0], SERVE[1], dt);
        if (d < 0.05) { w.ry = 0; w.timer -= dt; } // facing the machine (the bar is to +z)
        if (w.timer <= 0) {
          serving = null; w.cup = true;
          Object.assign(w, route([[w.x, w.z], ...EXIT, [w.seat.x, AISLE_Z], [w.seat.x, w.seat.z]]), { phase: 'out', u: 0 });
        }
      } else if (w.phase === 'out') {
        w.u += w.sp * dt; [w.x, w.z, w.ry] = along(w);
        if (w.u >= w.lens[w.lens.length - 1]) { w.phase = 'desk'; w.timer = 40 + Math.random() * 50; }
      }
    }
    runners.forEach((w, i) => {
      const walking = w.phase !== 'desk';
      const y = walking ? Math.abs(Math.sin(t * 7 + i)) * 0.05 : 0.48;
      m.compose(p.set(w.x, y, w.z), q.setFromEuler(e.set(walking ? 0 : 0.06, w.ry, 0)), s);
      beans.setMatrixAt(i, m);
      // the cup: carried in front, then set down on the desk
      if (w.cup) {
        const fx = Math.sin(w.ry), fz = Math.cos(w.ry);
        const cx = walking ? w.x + fx * 0.24 - fz * 0.12 : w.seat.x + Math.sin(w.seat.face) * 0.6 + 0.3, cz = walking ? w.z + fz * 0.24 + fx * 0.12 : w.seat.z + Math.cos(w.seat.face) * 0.6;
        m.compose(p.set(cx, walking ? y + 0.28 : 0.74, cz), q.identity(), s.set(1, 1, 1)); s.set(1.05, 1.05, 1.05);
      } else m.compose(p.set(0, -10, 0), q.identity(), s.set(1, 1, 1));
      s.set(1.05, 1.05, 1.05);
      cups.setMatrixAt(i, m);
    });
    beans.instanceMatrix.needsUpdate = true; cups.instanceMatrix.needsUpdate = true;
  });
  return runners.length;
}
