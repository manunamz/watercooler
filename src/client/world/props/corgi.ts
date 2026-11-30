/**
 * The SF nook's corgi, curled up asleep in its bed: a round loaf of a body, the white fluffy rump and
 * tail nub, a hind leg tucked in, its head resting on its front paws with the white blaze, a long snout and its tongue poking out,
 * big ears, eyes shut and a red collar. It breathes, and now and then an ear twitches.
 */
import * as THREE from 'three';
import { sleepZs } from './zzz';

export interface Corgi { group: THREE.Group; update(t: number): void }

/** The bed and its sleeper at (x, z), turned `ry`. */
export function buildCorgi(x: number, z: number, ry = 0): Corgi {
  const g = new THREE.Group();
  g.name = 'corgi';
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  const mat = (c: THREE.ColorRepresentation, roughness = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness });
  const fur = mat(0xe58c3f), white = mat(0xfff6ea), dark = mat(0x2b2d42, 0.5), pink = mat(0xf4a5a5);
  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], s: [number, number, number] = [1, 1, 1], r: [number, number, number] = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(...p); mesh.scale.set(...s); mesh.rotation.set(...r);
    parent.add(mesh);
    return mesh;
  };
  const ball = (r: number, seg = 18) => new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75));

  // the bed: a plump ring and a sunken cushion
  add(g, new THREE.TorusGeometry(0.36, 0.1, 12, 32), mat(0x8ecae6, 1), [0, 0.1, 0], [1, 1, 0.9], [Math.PI / 2, 0, 0]);
  add(g, new THREE.CylinderGeometry(0.34, 0.34, 0.07, 28), mat(0xc9d6ea, 1), [0, 0.035, 0]);

  // the body breathes as one piece: torso, rump, chest and the tucked hind leg
  const body = new THREE.Group();
  body.position.set(-0.02, 0.07, 0);
  g.add(body);
  add(body, ball(0.1), fur, [0, 0.085, 0], [1.75, 0.95, 1.15], [0, 0.25, 0]);
  add(body, ball(0.09), fur, [-0.15, 0.085, 0.06], [1.05, 1, 1.05]);
  add(body, ball(0.055), white, [-0.2, 0.08, 0.13], [1, 1, 0.8]); // the fluffy rump
  add(body, ball(0.03, 10), fur, [-0.235, 0.12, 0.08]); // tail nub
  add(body, ball(0.05), white, [0.12, 0.065, 0.06], [1.2, 0.9, 1.1]); // chest
  add(body, ball(0.055), fur, [-0.09, 0.06, 0.13], [1.2, 0.8, 0.8], [0, -0.4, 0]); // hind leg
  add(body, ball(0.028, 10), white, [-0.02, 0.025, 0.17], [1.4, 0.8, 1]); // hind foot
  // the side you see from the room: a white underside along the flank, a tucked hind leg with a
  // white sock, and the white ruff at its chest
  add(body, ball(0.1), white, [0.02, 0.05, -0.05], [1.45, 0.5, 0.8], [0, 0.25, 0]);
  add(body, ball(0.05), fur, [-0.11, 0.055, -0.1], [1.3, 0.75, 0.75], [0, 0.5, 0]);
  add(body, ball(0.026, 10), white, [-0.035, 0.025, -0.13], [1.5, 0.75, 1]);
  add(body, ball(0.055), white, [0.13, 0.08, -0.02], [1, 1.05, 1.1]);

  // front paws, side by side under the chin
  for (const dz of [0.02, 0.085]) add(g, new THREE.CapsuleGeometry(0.026, 0.09, 4, 10), white, [0.25, 0.095, dz], [1, 1, 1], [0, 0, Math.PI / 2]);

  // the head, resting on the paws and turned a little into the curl
  const head = new THREE.Group();
  head.position.set(0.2, 0.185, 0.06);
  head.rotation.set(0, -0.6, -0.12);
  g.add(head);
  add(head, ball(0.08), fur, [0, 0, 0], [1.05, 0.92, 1]);
  // a proper dog's snout, sticking out past the paws: that's what says dog rather than cat
  add(head, ball(0.05), white, [0.095, -0.028, 0], [1.6, 0.72, 0.9]); // muzzle
  add(head, ball(0.03, 10), white, [0.045, 0.035, 0], [1.5, 0.6, 0.45]); // blaze
  add(head, ball(0.02, 10), dark, [0.172, -0.012, 0], [1, 0.85, 1.1]); // nose
  add(head, ball(0.016, 10), pink, [0.15, -0.058, 0.012], [1.2, 0.45, 0.9]); // the tip of its tongue, poking out
  for (const s of [-1, 1]) {
    // shut eyes: little arcs
    add(head, new THREE.TorusGeometry(0.014, 0.0035, 4, 10, Math.PI), dark, [0.062, 0.012, s * 0.04], [1, 1, 1], [Math.PI, s * 0.6, 0]);
    add(head, ball(0.012, 8), pink, [0.06, -0.01, s * 0.05], [1, 0.6, 0.6]); // cheeks
  }
  const ears: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(-0.01, 0.06, s * 0.045);
    ear.rotation.set(s * 0.35, 0, -0.25);
    head.add(ear);
    add(ear, new THREE.ConeGeometry(0.036, 0.085, 12), fur, [0, 0.04, 0]);
    add(ear, new THREE.ConeGeometry(0.021, 0.055, 10), pink, [0.016, 0.032, 0], [1, 1, 0.5]);
    ears.push(ear);
  }
  // red collar and a gold tag
  add(g, new THREE.TorusGeometry(0.062, 0.012, 6, 20), mat(0xe63946, 0.5), [0.12, 0.15, 0.055], [1, 1, 1], [0, Math.PI / 2 - 0.35, 0.5]);
  add(g, new THREE.CylinderGeometry(0.014, 0.014, 0.004, 12), mat(0xffd166, 0.3), [0.14, 0.11, 0.075], [1, 1, 1], [Math.PI / 2, 0, 0.4]);

  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.userData.noOutline = true; } });
  const zzz = sleepZs(g, { x: 0.24, y: 0.3, z: 0.02 });
  const earRest = ears.map((e) => e.rotation.x);
  return {
    group: g,
    update(t) {
      const b = Math.sin(t * 1.3);
      zzz(t);
      body.scale.set(1 + b * 0.02, 1 + b * 0.035, 1 + b * 0.02);
      head.position.y = 0.185 + b * 0.003;
      // an ear flicks every few seconds
      const flick = Math.max(0, Math.sin(t * 0.9) - 0.97) * 12;
      ears[1].rotation.x = earRest[1] + flick * 0.4;
    },
  };
}
