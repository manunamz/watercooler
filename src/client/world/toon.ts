// Flat cartoon shading, after Agent Office (github.com/AgentSystemLabs/agent-office, MIT):
// a three-step light ramp on MeshToonMaterial, ink outlines on the people and props up close,
// and none on the room, so the scene reads like a sticker book.

import * as THREE from 'three';

export const INK = '#2b2d42';

let ramp: THREE.DataTexture | null = null;
/** Three bands of light: shade, mid and lit. */
export function gradientMap() {
  if (ramp) return ramp;
  ramp = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255, 185, 185, 185, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  return ramp;
}

export function toon(color: THREE.ColorRepresentation, opts: THREE.MeshToonMaterialParameters = {}) {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...opts });
  if (opts.opacity !== undefined && opts.opacity < 1) m.transparent = true;
  return m;
}

const converted = new WeakMap<THREE.Material, THREE.MeshToonMaterial>();
const KEEP: readonly string[] = ['map', 'alphaMap', 'emissiveMap', 'aoMap', 'lightMap', 'transparent', 'opacity', 'side', 'depthWrite', 'depthTest', 'vertexColors', 'alphaTest', 'fog', 'visible', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'name'];

/** The toon version of a standard material (the same object for the same material). */
export function toToon<M extends THREE.Material>(mat: M): M | THREE.MeshToonMaterial {
  if (!mat || (mat as THREE.Material & { isMeshToonMaterial?: boolean }).isMeshToonMaterial) return mat;
  const lit = mat as THREE.Material & Partial<Pick<THREE.MeshStandardMaterial, 'isMeshStandardMaterial' | 'color' | 'emissive' | 'emissiveIntensity'>> & { isMeshLambertMaterial?: boolean; isMeshPhongMaterial?: boolean; isMeshPhysicalMaterial?: boolean; transmission?: number };
  if (!(lit.isMeshStandardMaterial || lit.isMeshLambertMaterial || lit.isMeshPhongMaterial)) return mat;
  // see-through glass and water keep their physical look
  if (lit.isMeshPhysicalMaterial && (lit.transmission! > 0 || (lit.transparent && lit.opacity < 0.5))) return mat;
  const hit = converted.get(mat);
  if (hit) return hit;
  const t = new THREE.MeshToonMaterial({ gradientMap: gradientMap() });
  t.color.copy(lit.color!);
  if (lit.emissive) { t.emissive.copy(lit.emissive); t.emissiveIntensity = lit.emissiveIntensity!; }
  const from = mat as unknown as Record<string, unknown>, to = t as unknown as Record<string, unknown>;
  for (const k of KEEP) if (from[k] !== undefined) to[k] = from[k];
  t.userData = mat.userData;
  converted.set(mat, t);
  return t;
}

/** Swaps every standard material under `root` for its toon version. */
export function toonify<T extends THREE.Object3D>(root: T): T {
  root.traverse((node) => {
    const o = node as THREE.Mesh;
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) o.material = o.material.map(toToon);
    else o.material = toToon(o.material);
  });
  return root;
}

/** No ink outline for anything under `root` (instanced meshes and sprites can't take one anyway). */
export function noOutline(root: THREE.Object3D) {
  root.traverse((node) => {
    const o = node as THREE.Object3D & { material?: THREE.Material | THREE.Material[] };
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) m.userData.outlineParameters = { visible: false };
  });
}

/** Turns outlines off for what can't carry one: instanced meshes, see-through and unlit bits. */
export function outlineSafe(root: THREE.Object3D) {
  root.traverse((node) => {
    const o = node as THREE.Mesh & { isInstancedMesh?: boolean };
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const skip = o.isInstancedMesh || o.userData.noOutline || mats.some((m) => (m as THREE.ShaderMaterial).isShaderMaterial || (m as THREE.MeshBasicMaterial).isMeshBasicMaterial || m.transparent || (m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial);
    if (skip) for (const m of mats) m.userData.outlineParameters = { visible: false };
  });
}
