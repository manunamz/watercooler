/**
 * Little z's drifting up from a sleeping pet: three sprites on a loop, each rising, drifting and
 * fading, staggered so there's always one on its way.
 */
import * as THREE from 'three';

let zTex: THREE.Texture | null = null;
function texture() {
  if (zTex) return zTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!;
  x.font = '900 52px Nunito, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 8; x.strokeStyle = '#2b2d42'; x.strokeText('z', 32, 34);
  x.fillStyle = '#fff6ea'; x.fillText('z', 32, 34);
  zTex = new THREE.CanvasTexture(c); zTex.colorSpace = THREE.SRGBColorSpace;
  return zTex;
}

/** Adds the z's to `parent`, rising from `at`; returns the per-frame update. */
export function sleepZs(parent: THREE.Object3D, at: THREE.Vector3Like): (t: number) => void {
  const zs = [0, 1, 2].map(() => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture(), transparent: true, depthWrite: false }));
    s.userData.noOutline = true;
    parent.add(s);
    return s;
  });
  const period = 3.6;
  return (t) => {
    zs.forEach((s, i) => {
      const k = ((t / period + i / zs.length) % 1);
      s.position.set(at.x + k * 0.08 + Math.sin(k * 6 + i) * 0.015, at.y + k * 0.28, at.z + k * 0.04);
      s.scale.setScalar(0.035 + k * 0.045);
      (s.material as THREE.SpriteMaterial).opacity = Math.min(1, k * 4) * (1 - k);
    });
  };
}
