// What turns up in the water cooler's jug now and then, and how each visitor is drawn.

import * as THREE from 'three';
import { canvasTexture, rng } from '../../world/util';
import { toToon } from '../../world/toon';

// toon-shaded everywhere except the glass, water and bubbles
const std = (o: THREE.MeshStandardMaterialParameters) => toToon(new THREE.MeshStandardMaterial(o));

/** What can turn up in the jug, and how each is drawn. */
export interface SurpriseSpec {
  label: string;
  body: number;
  fin?: number;
  belly?: number;
  beak?: number;
  spots?: number;
  stripes?: boolean;
  puffer?: boolean;
  duck?: boolean;
  sealion?: boolean;
  whiskers?: boolean;
  sleepy?: boolean;
  flame?: boolean;
}

export const SURPRISES = {
  goldfish: { label: 'a goldfish', body: 0xff8a1f, fin: 0xffb35c, belly: 0xffd29a },
  clownfish: { label: 'a clownfish', body: 0xff6a12, fin: 0xff6a12, belly: 0xff8c3a, stripes: true },
  pufferfish: { label: 'a pufferfish', body: 0xe8d08a, fin: 0xd8b860, belly: 0xfff4d0, puffer: true },
  duck: { label: 'a rubber duck', duck: true, body: 0xffd02a, beak: 0xff8a1a },
  sealion: { label: 'a very small sea lion', sealion: true, body: 0x6a5240, belly: 0x8a6e56 },
  catfish: { label: 'a sooty catfish', body: 0x2e2a28, fin: 0x3a3430, belly: 0x6a5e54, spots: 0xff8a2a, whiskers: true, sleepy: true },
  fireduck: { label: 'a rubber duck whose tail is on fire', duck: true, body: 0x3a3532, beak: 0xc8923a, flame: true },
} satisfies Record<string, SurpriseSpec>;

export type SurpriseKind = keyof typeof SURPRISES;

export function fishMesh(spec: SurpriseSpec) {
  const g = new THREE.Group();
  const mat = (c: THREE.ColorRepresentation | undefined, extra: THREE.MeshStandardMaterialParameters = {}) => std({ color: c, roughness: 0.45, ...extra });
  if (spec.duck) {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 14), mat(spec.body, { roughness: 0.3 }));
    body.scale.set(1.25, 0.85, 1);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.019, 16, 12), body.material);
    head.position.set(0.024, 0.028, 0);
    const beak = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 8), mat(spec.beak));
    beak.scale.set(1.5, 0.5, 1); beak.position.set(0.043, 0.025, 0);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.022, 10), body.material);
    tail.rotation.z = 1.0; tail.position.set(-0.034, 0.012, 0);
    g.add(body, head, beak, tail);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 8, 6), mat(0x111111));
      eye.position.set(0.034, 0.035, s * 0.012); g.add(eye);
    }
    if (spec.flame) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.03, 8), new THREE.MeshBasicMaterial({ color: 0xff7a18, transparent: true, opacity: 0.9 }));
      flame.position.set(-0.04, 0.034, 0); flame.name = 'flame'; g.add(flame);
    }
    g.userData.floats = true;
    return g;
  }
  if (spec.sealion) {
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.05, 6, 14), mat(spec.body, { roughness: 0.35 }));
    body.rotation.z = Math.PI / 2;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.016, 14, 10), body.material);
    head.position.set(0.04, 0.01, 0);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), mat(spec.belly));
    snout.position.set(0.054, 0.006, 0);
    g.add(body, head, snout);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.003, 8, 6), mat(0x111111));
      eye.position.set(0.05, 0.016, s * 0.008); g.add(eye);
      const flip = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), body.material);
      flip.scale.set(1, 0.25, 0.6); flip.position.set(0.01, -0.012, s * 0.016); g.add(flip);
    }
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), body.material);
    tail.scale.set(0.5, 0.2, 1.4); tail.position.set(-0.045, 0, 0); tail.name = 'tail'; g.add(tail);
    return g;
  }
  let bodyMap: THREE.CanvasTexture | null = null;
  if (spec.stripes || spec.spots) {
    bodyMap = canvasTexture(256, 128, (c, w, h) => {
      c.fillStyle = `#${new THREE.Color(spec.body).getHexString()}`; c.fillRect(0, 0, w, h);
      if (spec.stripes) {
        for (const x of [0.28, 0.52, 0.78]) {
          c.fillStyle = '#111'; c.fillRect(x * w - 12, 0, 24, h);
          c.fillStyle = '#fff'; c.fillRect(x * w - 8, 0, 16, h);
        }
      }
      if (spec.spots) {
        const r = rng(9);
        for (let i = 0; i < 40; i++) { c.fillStyle = `#${new THREE.Color(spec.spots).getHexString()}`; c.beginPath(); c.arc(r() * w, r() * h, 2 + r() * 3, 0, 7); c.fill(); }
      }
    });
  }
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.022, 24, 16), mat(spec.body, { map: bodyMap, roughness: 0.3 }));
  body.scale.set(1.6, 1, spec.puffer ? 1 : 0.62);
  body.name = 'body';
  g.add(body);
  const finMat = mat(spec.fin, { side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0); tailShape.quadraticCurveTo(-0.02, 0.022, -0.03, 0.024); tailShape.quadraticCurveTo(-0.022, 0, -0.03, -0.024); tailShape.quadraticCurveTo(-0.02, -0.022, 0, 0);
  const tail = new THREE.Mesh(new THREE.ShapeGeometry(tailShape), finMat);
  tail.position.x = -0.03; tail.name = 'tail';
  g.add(tail);
  const dorsal = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.015, 0), new THREE.Vector2(0.01, 0), new THREE.Vector2(-0.01, 0.014)])), finMat);
  dorsal.position.y = 0.019; g.add(dorsal);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 10, 8), mat(0xffffff, { roughness: 0.2 }));
    eye.position.set(0.024, 0.006, s * 0.011);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 8, 6), mat(0x0a0a0a, { roughness: 0.1 }));
    pupil.position.set(0.0275, 0.006, s * 0.0135);
    g.add(eye, pupil);
    if (spec.sleepy) {
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(spec.body));
      lid.position.copy(eye.position); lid.rotation.z = -0.5; g.add(lid);
    }
    if (spec.whiskers) {
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0004, 0.03, 4), mat(0x2e2826));
      wh.position.set(0.04, -0.008, s * 0.012); wh.rotation.set(s * 0.6, 0, 1.0); g.add(wh);
    }
  }
  if (spec.puffer) {
    const spikes = new THREE.Group(); spikes.name = 'spikes';
    const sm = mat(0xc8a858);
    const r = rng(4);
    for (let i = 0; i < 46; i++) {
      const d = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.0025, 0.01, 4), sm);
      sp.position.copy(d).multiplyScalar(0.024);
      sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      spikes.add(sp);
    }
    spikes.scale.setScalar(0.6);
    g.add(spikes);
  }
  return g;
}
