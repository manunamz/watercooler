/**
 * The SF nook's office cat, an orange tabby curled up asleep in its bed: a round loaf of a body with
 * darker stripes, its head tucked against its side, small ears, eyes shut, a pink nose and whiskers,
 * white paws and chin, and a long striped tail wrapped round to its nose. It breathes, the tail tip
 * flicks, and now and then an ear twitches.
 */
import * as THREE from 'three';

export interface Cat { group: THREE.Group; update(t: number): void }

/** The bed and its sleeper at (x, z), turned `ry`. */
export function buildCat(x: number, z: number, ry = 0): Cat {
  const g = new THREE.Group();
  g.name = 'cat';
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  const mat = (c: THREE.ColorRepresentation, roughness = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness });
  const fur = mat(0xf2a04e), stripe = mat(0xc8662a), white = mat(0xfff6ea), dark = mat(0x2b2d42, 0.5), pink = mat(0xf4a5a5);
  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], s: [number, number, number] = [1, 1, 1], r: [number, number, number] = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(...p); mesh.scale.set(...s); mesh.rotation.set(...r);
    parent.add(mesh);
    return mesh;
  };
  const ball = (r: number, seg = 18) => new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75));
  // tabby stripes, painted on: bands across a sphere whose poles run nose to tail
  const tabby = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = '#f2a04e'; x.fillRect(0, 0, 64, 128);
    x.fillStyle = '#c8662a';
    for (let y = 18; y < 116; y += 15) { x.beginPath(); x.ellipse(32, y, 40, 3.2, 0, 0, Math.PI * 2); x.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
  })();

  // the bed: a plump ring and a sunken cushion
  add(g, new THREE.TorusGeometry(0.33, 0.09, 12, 32), mat(0x8ecae6, 1), [0, 0.09, 0], [1, 1, 0.9], [Math.PI / 2, 0, 0]);
  add(g, new THREE.CylinderGeometry(0.31, 0.31, 0.06, 28), mat(0xfff1c4, 1), [0, 0.03, 0]);

  // the body: one round loaf that breathes, with tabby stripes over its back
  const body = new THREE.Group();
  body.position.set(-0.02, 0.06, 0);
  g.add(body);
  add(body, ball(0.13, 24), tabby, [0, 0.08, 0], [0.72, 1.15, 1], [0, 0, Math.PI / 2]);
  add(body, ball(0.045), white, [0.1, 0.035, 0.07], [1.2, 0.7, 1]); // white paws tucked in front
  add(body, ball(0.045), fur, [-0.08, 0.04, 0.1], [1.3, 0.7, 0.9]); // the hind leg

  // the head, tucked against its side and turned toward the room
  const head = new THREE.Group();
  head.position.set(0.11, 0.12, 0.08);
  head.rotation.set(0.15, -0.6, -0.25);
  g.add(head);
  add(head, ball(0.07), fur, [0, 0, 0], [1, 0.88, 1.05]);
  add(head, ball(0.035, 12), white, [0.05, -0.025, 0], [0.9, 0.75, 1.3]); // chin and muzzle
  add(head, ball(0.009, 8), pink, [0.07, -0.006, 0]); // nose
  for (const s of [-1, 1]) {
    // shut eyes: little arcs
    add(head, new THREE.TorusGeometry(0.012, 0.003, 4, 10, Math.PI), dark, [0.058, 0.014, s * 0.03], [1, 1, 1], [Math.PI, s * 0.7, 0]);
    // whiskers
    for (const w of [-1, 1]) add(head, new THREE.CylinderGeometry(0.0012, 0.0012, 0.07, 3), white, [0.06, -0.012 + w * 0.006, s * 0.05], [1, 1, 1], [Math.PI / 2 + s * 0.3, 0, w * 0.15]);
  }
  const ears: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(-0.005, 0.052, s * 0.038);
    ear.rotation.set(s * 0.3, 0, -0.1);
    head.add(ear);
    add(ear, new THREE.ConeGeometry(0.026, 0.05, 4), fur, [0, 0.022, 0], [1, 1, 0.7], [0, Math.PI / 4, 0]);
    add(ear, new THREE.ConeGeometry(0.014, 0.032, 4), pink, [0.008, 0.016, 0], [1, 1, 0.5], [0, Math.PI / 4, 0]);
    ears.push(ear);
  }

  // the tail wraps round the front to its nose, in segments so the tip can flick
  const tail: THREE.Object3D[] = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = Math.PI * 1.05 + (i / (n - 1)) * Math.PI * 1.05; // from the rump, round the far side, to the face
    const r = 0.185 - i * 0.003;
    tail.push(add(g, ball(0.032 - i * 0.0012, 12), i % 2 ? stripe : fur, [Math.cos(a) * r - 0.02, 0.06, -Math.sin(a) * r], [1.25, 0.85, 1.25]));
  }
  // (the tip ends up just under the chin)
  tail[n - 1].position.y = 0.065;

  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.userData.noOutline = true; } });
  const tip = tail[n - 1], tipX = tip.position.x, tipZ = tip.position.z;
  const earRest = ears.map((e) => e.rotation.x);
  return {
    group: g,
    update(t) {
      const b = Math.sin(t * 1.2);
      body.scale.set(1 + b * 0.02, 1 + b * 0.04, 1 + b * 0.02);
      head.position.y = 0.12 + b * 0.003;
      // the tail tip flicks, slowly
      const f = Math.sin(t * 0.7) * Math.max(0, Math.sin(t * 0.23));
      tip.position.set(tipX + f * 0.012, 0.065 + Math.abs(f) * 0.01, tipZ + f * 0.01);
      // an ear twitches every few seconds
      const flick = Math.max(0, Math.sin(t * 0.9) - 0.97) * 12;
      ears[0].rotation.x = earRest[0] - flick * 0.4;
    },
  };
}
