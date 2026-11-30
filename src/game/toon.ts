// Flat cartoon shading, after Agent Office (github.com/AgentSystemLabs/agent-office, MIT):
// a three-step light ramp on MeshToonMaterial, ink outlines on the people and props up close,
// and none on the room, so the scene reads like a sticker book.

import * as THREE from 'three';

export const INK = '#2b2d42';

let ramp = null;
/** Three bands of light: shade, mid and lit. */
export function gradientMap() {
  if (ramp) return ramp;
  ramp = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255, 185, 185, 185, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  return ramp;
}

export function toon(color, opts: any = {}) {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...opts });
  if (opts.opacity !== undefined && opts.opacity < 1) m.transparent = true;
  return m;
}

const converted = new WeakMap();
const KEEP = ['map', 'alphaMap', 'emissiveMap', 'aoMap', 'lightMap', 'transparent', 'opacity', 'side', 'depthWrite', 'depthTest', 'vertexColors', 'alphaTest', 'fog', 'visible', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'name'];

/** The toon version of a standard material (the same object for the same material). */
export function toToon(mat) {
  if (!mat || mat.isMeshToonMaterial) return mat;
  if (!(mat.isMeshStandardMaterial || mat.isMeshLambertMaterial || mat.isMeshPhongMaterial)) return mat;
  // see-through glass and water keep their physical look
  if (mat.isMeshPhysicalMaterial && (mat.transmission > 0 || (mat.transparent && mat.opacity < 0.5))) return mat;
  const hit = converted.get(mat);
  if (hit) return hit;
  const t = new THREE.MeshToonMaterial({ gradientMap: gradientMap() });
  t.color.copy(mat.color);
  if (mat.emissive) { t.emissive.copy(mat.emissive); t.emissiveIntensity = mat.emissiveIntensity; }
  for (const k of KEEP) if (mat[k] !== undefined) t[k] = mat[k];
  t.userData = mat.userData;
  converted.set(mat, t);
  return t;
}

/** Swaps every standard material under `root` for its toon version. */
export function toonify(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) o.material = o.material.map(toToon);
    else o.material = toToon(o.material);
  });
  return root;
}

/** No ink outline for anything under `root` (instanced meshes and sprites can't take one anyway). */
export function noOutline(root) {
  root.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) m.userData.outlineParameters = { visible: false };
  });
}

/** Turns outlines off for what can't carry one: instanced meshes, see-through and unlit bits. */
export function outlineSafe(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const skip = o.isInstancedMesh || o.userData.noOutline || mats.some((m) => m.isShaderMaterial || m.isMeshBasicMaterial || m.transparent || m.isMeshPhysicalMaterial);
    if (skip) for (const m of mats) m.userData.outlineParameters = { visible: false };
  });
}
