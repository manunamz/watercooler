/**
 * The SF nook's office cat, an orange tabby curled up asleep in its bed: a round loaf of a body with
 * darker stripes, its head tucked against its side, small ears, eyes shut, a pink nose and whiskers,
 * white paws and chin, and a long striped tail wrapped round to its nose. It breathes, the tail tip
 * flicks, and now and then an ear twitches.
 */
import * as THREE from 'three';
import { sleepZs } from './zzz';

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
  // (u runs round the body, with its back at u = 0.5; v runs nose to tail)
  const painted = (w: number, h: number, paint: (x: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d')!;
    x.fillStyle = '#f2a04e'; x.fillRect(0, 0, w, h);
    paint(x);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
  };
  const tabby = painted(128, 128, (x) => {
    // a cream belly underneath, darker along the spine, and thin wavy stripes over the back
    const g = x.createLinearGradient(0, 0, 128, 0);
    g.addColorStop(0, '#fff1dc'); g.addColorStop(0.18, '#f2a04e'); g.addColorStop(0.5, '#e8893a'); g.addColorStop(0.82, '#f2a04e'); g.addColorStop(1, '#fff1dc');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = '#c0592a'; x.lineCap = 'round';
    for (let v = 16, i = 0; v < 118; v += 11 + (i % 3), i++) {
      x.lineWidth = 2.6 + (i % 2) * 1.2;
      x.beginPath();
      for (let u = 26; u <= 102; u += 4) x.lineTo(u, v + Math.sin(u * 0.15 + i) * 2.4);
      x.stroke();
    }
  });
  // the head: stripes running back from the crown (the tabby "M")
  const tabbyHead = painted(64, 64, (x) => {
    x.strokeStyle = '#c0592a'; x.lineCap = 'round'; x.lineWidth = 2.2;
    for (let u = 2; u < 64; u += 6) { x.beginPath(); x.moveTo(u, 0); x.lineTo(u + 1, 15); x.stroke(); }
  });
  // the tail: rings along it
  const tabbyTail = painted(64, 16, (x) => {
    x.fillStyle = '#c0592a';
    for (let u = 4; u < 56; u += 10) x.fillRect(u, 0, 4, 16);
  });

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
  add(head, ball(0.07), tabbyHead, [0, 0, 0], [1, 0.88, 1.05], [0, -Math.PI / 2, 0]);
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

  // the tail: one smooth curve from the rump, round the front of the body to its nose
  const tail = new THREE.Group();
  g.add(tail);
  const pts = Array.from({ length: 9 }, (_, i) => {
    const a = Math.PI * 1.02 + (i / 8) * Math.PI * 1.02;
    const r = 0.17 - i * 0.002;
    return new THREE.Vector3(Math.cos(a) * r - 0.02, 0.06 + Math.sin(i / 8 * Math.PI) * 0.01, Math.sin(a) * r);
  });
  const curve = new THREE.CatmullRomCurve3(pts);
  add(tail, new THREE.TubeGeometry(curve, 40, 0.026, 10), tabbyTail, [0, 0, 0]);
  add(tail, ball(0.026, 12), stripe, curve.getPoint(1).toArray() as [number, number, number]); // the dark tip
  add(tail, ball(0.026, 12), fur, curve.getPoint(0).toArray() as [number, number, number]);
  const zzz = sleepZs(g, { x: 0.12, y: 0.24, z: -0.02 });

  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.userData.noOutline = true; } });
  const earRest = ears.map((e) => e.rotation.x);
  return {
    group: g,
    update(t) {
      const b = Math.sin(t * 1.2);
      body.scale.set(1 + b * 0.02, 1 + b * 0.04, 1 + b * 0.02);
      head.position.y = 0.12 + b * 0.003;
      // the tail stirs, slowly, now and then
      tail.rotation.y = Math.sin(t * 0.7) * Math.max(0, Math.sin(t * 0.23)) * 0.04;
      zzz(t);
      // an ear twitches every few seconds
      const flick = Math.max(0, Math.sin(t * 0.9) - 0.97) * 12;
      ears[0].rotation.x = earRest[0] - flick * 0.4;
    },
  };
}
