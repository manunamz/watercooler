/**
 * An articulated desk lamp in the Luxo style: a round base, two arms with their springs, and a cone
 * head with a warm bulb. Its own group (not merged with the room) so it can light up and be clicked,
 * like the bonsai: it's a link to the list of Pixar film references, where this lamp is a regular.
 */
import * as THREE from 'three';

const PIXAR_REFERENCES = 'https://en.wikipedia.org/wiki/List_of_Pixar_film_references';

/** The lamp at (x, y, z) on a desk, `scale` times life size, its head turned `ry` toward whoever's looking. */
export function buildLamp(x: number, y: number, z: number, { color = 0xffd166, scale = 1, ry = 0 }: { color?: THREE.ColorRepresentation; scale?: number; ry?: number } = {}): THREE.Group {
  const g = new THREE.Group();
  g.name = 'lamp';
  g.position.set(x, y, z);
  g.rotation.y = ry;
  g.scale.setScalar(scale);
  const mat = (c: THREE.ColorRepresentation) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45 });
  const metal = mat(color);
  const dark = mat(0x3d405b);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, px: number, py: number, pz: number, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(px, py, pz);
    mesh.rotation.z = rz;
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  // base and its collar
  add(new THREE.CylinderGeometry(0.075, 0.085, 0.025, 24), metal, 0, 0.0125, 0);
  add(new THREE.CylinderGeometry(0.018, 0.022, 0.03, 12), dark, 0, 0.04, 0);
  // lower arm leaning back, upper arm reaching forward, joints and springs at the elbows
  const elbow = new THREE.Vector3(-0.07, 0.24, 0);
  const wrist = new THREE.Vector3(0.1, 0.36, 0);
  const strut = (a: THREE.Vector3, b: THREE.Vector3) => {
    const d = new THREE.Vector3().subVectors(b, a);
    for (const off of [-0.012, 0.012]) {
      const m = add(new THREE.CylinderGeometry(0.006, 0.006, d.length(), 6), metal, (a.x + b.x) / 2, (a.y + b.y) / 2, off);
      m.rotation.z = Math.atan2(-d.x, d.y);
    }
    const spring = add(new THREE.CylinderGeometry(0.007, 0.007, d.length() * 0.6, 6), dark, (a.x + b.x) / 2 + 0.012, (a.y + b.y) / 2, 0);
    spring.rotation.z = Math.atan2(-d.x, d.y);
  };
  strut(new THREE.Vector3(0, 0.05, 0), elbow);
  strut(elbow, wrist);
  for (const j of [elbow, wrist]) add(new THREE.SphereGeometry(0.016, 10, 8), dark, j.x, j.y, j.z);
  // the head: a cone tipped down and forward, a bulb glowing inside
  const head = new THREE.Group();
  head.position.copy(wrist);
  head.rotation.z = -2.2;
  g.add(head);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.11, 20, 1, true), new THREE.MeshStandardMaterial({ color, roughness: 0.45, side: THREE.DoubleSide }));
  shade.position.y = -0.055;
  shade.castShadow = true;
  head.add(shade);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), dark);
  head.add(cap);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe9a8, emissiveIntensity: 1.2 }));
  bulb.position.y = -0.085;
  head.add(bulb);
  g.userData.link = { url: PIXAR_REFERENCES, label: '💡 Pixar film references', hint: 'en.wikipedia.org ↗' };
  return g;
}
