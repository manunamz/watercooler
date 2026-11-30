import * as THREE from 'three';

/**
 * A bonsai: a glazed pot on little feet, a twisting trunk and cloud pads of leaves. It's its own
 * group (not merged with the room) so it can light up and be clicked: it's a link to
 * wikibonsai.io, the maker's other project. `charred` is for the office that's on fire.
 */
export function buildBonsai(x: number, y: number, z: number, { scale = 1, charred = false } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  g.name = 'bonsai';
  // soot dulls everything when it's burning
  const mat = (c: THREE.ColorRepresentation) => new THREE.MeshStandardMaterial({ color: charred ? new THREE.Color(c).lerp(new THREE.Color(0x2a1a10), 0.45) : c, roughness: 0.6 });
  const add = (geo: THREE.BufferGeometry, c: THREE.ColorRepresentation, px: number, py: number, pz: number) => { const m = new THREE.Mesh(geo, mat(c)); m.position.set(px, py, pz); m.castShadow = true; g.add(m); return m; };
  // pot: a shallow rounded tray, glazed blue, with a rim and four little feet
  add(new THREE.CylinderGeometry(0.13, 0.11, 0.06, 28), 0x3d6fb8, 0, 0.045, 0).scale.set(1, 1, 0.68);
  add(new THREE.TorusGeometry(0.128, 0.012, 8, 28), 0x2f5a9c, 0, 0.075, 0).rotation.x = Math.PI / 2;
  g.children[g.children.length - 1].scale.set(1, 0.68, 1);
  for (const [fx, fz] of [[-0.08, -0.05], [0.08, -0.05], [-0.08, 0.05], [0.08, 0.05]]) add(new THREE.BoxGeometry(0.03, 0.02, 0.03), 0x2b2d42, fx, 0.01, fz);
  add(new THREE.CylinderGeometry(0.118, 0.118, 0.008, 28), 0x6b8f3a, 0, 0.074, 0).scale.set(1, 1, 0.66); // moss
  // trunk: a tapering S-curve, then two branches
  const bark = 0x7a5236;
  const curve = new THREE.CatmullRomCurve3(([[0, 0.07, 0], [0.03, 0.14, 0.01], [-0.02, 0.21, 0], [0.01, 0.27, -0.01], [0.05, 0.31, 0]] as [number, number, number][]).map((p) => new THREE.Vector3(...p)));
  const trunk = new THREE.TubeGeometry(curve, 24, 0.022, 8, false);
  // taper: pull the tube's radius in toward its top
  const pos = trunk.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.floor(i / 9) / 24;
    curve.getPointAt(Math.min(1, t), c);
    v.fromBufferAttribute(pos, i).sub(c).multiplyScalar(1.15 - t * 0.6).add(c);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  trunk.computeVertexNormals();
  add(trunk, bark, 0, 0, 0);
  for (const [a, b] of [[[0.0, 0.21, 0], [-0.1, 0.25, 0.02]], [[0.02, 0.26, 0], [0.11, 0.27, -0.02]]] as [number, number, number][][]) {
    const br = new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(...a), new THREE.Vector3(...b)), 4, 0.011, 6, false);
    add(br, bark, 0, 0, 0);
  }
  // cloud pads: squashed clusters of puffs, two greens, the light one on top
  for (const [px, py, pz, s] of [[-0.12, 0.27, 0.02, 0.9], [0.13, 0.29, -0.02, 0.85], [0.05, 0.35, 0, 1.1]]) {
    for (const [dx, dy, dz, r, col] of [[0, 0, 0, 0.055, charred ? 0x6a5a26 : 0x5fa83f], [-0.04, -0.005, 0.02, 0.04, charred ? 0x4a3a1a : 0x4f9636], [0.045, -0.004, -0.015, 0.042, charred ? 0x5a4220 : 0x4f9636], [0.01, 0.022, 0.005, 0.04, charred ? 0x7a6a30 : 0x7cc455]]) {
      add(new THREE.SphereGeometry(r * s, 14, 10), col, px + dx * s, py + dy * s, pz + dz * s).scale.set(1.25, 0.62, 1.05);
    }
  }
  g.userData.link = { url: 'https://wikibonsai.io', label: '🎋 WikiBonsai', hint: 'wikibonsai.io ↗' };
  return g;
}

