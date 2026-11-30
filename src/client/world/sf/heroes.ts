// The named towers in and around the window, by their real shape and character, at their true places
// and full heights: 555 California's dark granite with its serrated vertical bays, 345 California with
// its four pinnacles, 101 California's glass cylinder with its sloped glass hall, and the four
// Embarcadero Center slabs with their ribbed concrete faces. (Salesforce Tower and the Transamerica
// Pyramid are in landmarks.ts; Millennium Tower, 181 Fremont and One Rincon Hill stand behind the
// office's walls, so they're left to the data.) Their OSM footprints are skipped (heroExclusions).

import * as THREE from 'three';
import { canvasTexture, cyl, rng } from '../util';
import { groundY, ll } from './geo';
import type { Ring } from './kit';
import { Acc, flatRoof, walls } from './shapes';
import type { Exclusion } from './sites';

type NightList = { mat: THREE.Material & { emissiveIntensity: number }; max: number }[];
type LatLon = [number, number];
const SITES = {
  ca555: [37.79194, -122.40378] as LatLon,
  ca345: [37.79264, -122.40125] as LatLon,
  ca101: [37.79266, -122.39788] as LatLon,
  ec1: [37.79488, -122.39996] as LatLon, ec2: [37.79484, -122.39870] as LatLon, ec3: [37.79470, -122.39750] as LatLon, ec4: [37.79455, -122.39600] as LatLon,
};
export function heroExclusions(): Exclusion[] {
  const r: Record<keyof typeof SITES, number> = { ca555: 52, ca345: 30, ca101: 34, ec1: 48, ec2: 48, ec3: 48, ec4: 48 };
  return (Object.keys(SITES) as (keyof typeof SITES)[]).map((k) => { const [x, z] = ll(...SITES[k]); return { x, z, r: r[k] }; });
}

// one facade tile: piers and glass strips (vertical bays), drawn plainly and for night
function stripTex(wall: string, glass: string, strips: number, seed: number) {
  const draw = (lit: boolean) => (g: CanvasRenderingContext2D, w: number, h: number) => {
    const r = rng(seed);
    g.fillStyle = lit ? '#000' : wall; g.fillRect(0, 0, w, h);
    const sw = w / strips;
    for (let i = 0; i < strips; i++) for (let f = 0; f < 4; f++) {
      const x = i * sw + sw * 0.22, y = f * h / 4 + 6, ww = sw * 0.56, hh = h / 4 - 12;
      if (lit) { if (r() > 0.5) { g.fillStyle = r() < 0.7 ? '#ffd27a' : '#ffe6b0'; g.fillRect(x, y, ww, hh); } continue; }
      g.fillStyle = glass; g.fillRect(x, y, ww, hh);
      g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(x + ww * 0.15, y, ww * 0.12, hh);
    }
  };
  const map = canvasTexture(128, 256, draw(false)), lit = canvasTexture(128, 256, draw(true));
  for (const t of [map, lit]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return { map, lit };
}

const rect = (cx: number, cz: number, w: number, d: number, yaw = 0): Ring => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return ([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as [number, number][]).map(([x, z]) => [cx + x * c + z * s, cz - x * s + z * c]);
};
// a box whose long faces are serrated into shallow vertical bays (555 California, Embarcadero Center)
function serrated(cx: number, cz: number, w: number, d: number, bay: number, depth: number): Ring {
  const out: Ring = [];
  const n = Math.max(2, Math.round(w / bay)), step = w / n;
  for (let i = 0; i < n; i++) { const x = -w / 2 + i * step; out.push([cx + x, cz - d / 2], [cx + x + step / 2, cz - d / 2 - depth]); }
  out.push([cx + w / 2, cz - d / 2], [cx + w / 2, cz + d / 2]);
  for (let i = 0; i < n; i++) { const x = w / 2 - i * step; out.push([cx + x, cz + d / 2], [cx + x - step / 2, cz + d / 2 + depth]); }
  out.push([cx - w / 2, cz + d / 2]);
  return out;
}
const circle = (cx: number, cz: number, r: number, n = 28): Ring => Array.from({ length: n }, (_, i) => [cx + Math.cos(-i / n * Math.PI * 2) * r, cz + Math.sin(-i / n * Math.PI * 2) * r] as [number, number]);

export function buildHeroTowers(group: THREE.Group, night: NightList) {
  const looks = {
    granite: stripTex('#5b4750', '#2f3e52', 4, 5),
    concrete: stripTex('#f2ebe0', '#5d6e80', 3, 7),
    glass: stripTex('#dcebf4', '#7fb0d4', 4, 9),
    pink: stripTex('#dcb4a4', '#7f98b0', 3, 11),
  };
  const accs = { granite: new Acc(), concrete: new Acc(), glass: new Acc(), pink: new Acc() };
  const roofs = new Acc(false), W: [number, number, number] = [1, 1, 1];
  const extrude = (k: keyof typeof accs, ring: Ring, y0: number, y1: number, tile = 6, top: [number, number, number] = W) => walls(accs[k], ring, y0, y1, y0, tile, 14, W, 0, true, top);
  const at = (k: keyof typeof SITES) => { const [x, z] = ll(...SITES[k]); return { x, z, g: groundY(x, z) }; };
  const extra: THREE.BufferGeometry[] = [];

  // 555 California: dark red granite, serrated bays, a slim flat top
  { const p = at('ca555'), H = 237;
    extrude('granite', serrated(p.x, p.z, 52, 34, 4.5, 1.6), p.g - 2, p.g + H, 4.5);
    flatRoof(roofs, rect(p.x, p.z, 52, 34), p.g + H, [0.32, 0.27, 0.3]);
    extrude('granite', rect(p.x, p.z - 30, 70, 14), p.g - 2, p.g + 9, 6); flatRoof(roofs, rect(p.x, p.z - 30, 70, 14), p.g + 9, [0.85, 0.82, 0.78]); }
  // 345 California: pinkish granite, four pinnacles on top
  { const p = at('ca345'), H = 212;
    extrude('pink', rect(p.x, p.z, 34, 28), p.g - 2, p.g + H, 5);
    flatRoof(roofs, rect(p.x, p.z, 34, 28), p.g + H, [0.85, 0.78, 0.74]);
    for (const [dx, dz] of [[-14, -11], [14, -11], [-14, 11], [14, 11]]) {
      extra.push(cyl(2.2, 3, 18, 0xdcb4a4, p.x + dx, p.g + H, p.z + dz, 8), new THREE.SphereGeometry(2.6, 10, 8).translate(p.x + dx, p.g + H + 20, p.z + dz));
    } }
  // 101 California: a glass cylinder with a stepped top and a sloped glass hall at its foot. It stands
  // right in the line to the Transamerica Pyramid, so it's drawn shorter than its 183 m (COMPOSE's
  // spirit: accurate, but the icon stays in the window)
  { const p = at('ca101'), H = 135;
    extrude('glass', circle(p.x, p.z, 24), p.g - 2, p.g + H * 0.86, 6, [1.08, 1.1, 1.12]);
    extrude('glass', circle(p.x - 4, p.z - 3, 19), p.g + H * 0.86, p.g + H, 6, [1.1, 1.12, 1.15]);
    flatRoof(roofs, circle(p.x, p.z, 24), p.g + H * 0.86, [0.88, 0.9, 0.92]); flatRoof(roofs, circle(p.x - 4, p.z - 3, 19), p.g + H, [0.88, 0.9, 0.92]);
    const hall = new THREE.ConeGeometry(30, 20, 4, 1, true).rotateY(Math.PI / 4).translate(p.x + 30, p.g + 10, p.z + 26);
    extra.push(hall); }
  // the Embarcadero Center: four ribbed slabs, east to west, on a low podium
  for (const [k, H] of [['ec1', 173], ['ec2', 128], ['ec3', 128], ['ec4', 174]] as [keyof typeof SITES, number][]) {
    const p = at(k);
    extrude('concrete', serrated(p.x, p.z, 64, 22, 4.2, 1.4), p.g - 2, p.g + H, 4.2);
    flatRoof(roofs, rect(p.x, p.z, 64, 22), p.g + H, [0.88, 0.86, 0.82]);
    extrude('concrete', rect(p.x, p.z, 80, 44), p.g - 2, p.g + 14, 6); flatRoof(roofs, rect(p.x, p.z, 80, 44), p.g + 14, [0.72, 0.82, 0.66]);
  }
  for (const [k, acc] of Object.entries(accs) as [keyof typeof accs, Acc][]) {
    if (!acc.count) continue;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: looks[k].map, emissiveMap: looks[k].lit, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.7, side: THREE.DoubleSide });
    const m = new THREE.Mesh(acc.geometry(), mat); m.userData.noOutline = true; group.add(m);
    night.push({ mat, max: 1.0 });
  }
  const rm = new THREE.Mesh(roofs.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
  rm.userData.noOutline = true; group.add(rm);
  for (const g of extra) {
    const isGlass = g.type === 'ConeGeometry';
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: isGlass ? 0xbfe0f4 : 0xdcb4a4, roughness: 0.5, side: THREE.DoubleSide }));
    m.userData.noOutline = true; group.add(m);
  }
}
