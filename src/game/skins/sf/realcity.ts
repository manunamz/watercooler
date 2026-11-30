// San Francisco from open data, as seen from the corner office: loads the baked city (OpenStreetMap
// footprints, streets, parks, trees; AWS Terrain Tiles elevation), builds it in the cozy toon style,
// and puts the hand-made landmarks and all the moving things at their true coordinates.
// Map data © OpenStreetMap contributors (ODbL); elevation from USGS 3DEP via AWS Terrain Tiles.

import * as THREE from 'three';
import { box, canvasTexture, lerp, merged, rng, vc } from '../../util.js';
import { loadCityData } from './data.js';
import { CITY_YAW, COMPOSE, GROUND, SEA, groundY, isWater, ll, rawElev, setGeo } from './geo.js';
import { buildCityFromData, buildPiers, buildStreetCars } from './city.js';
import { SITES, exclusions, buildCableCars, buildChinatown, buildChurch, buildLombard, buildPier39, buildMarina, buildAlcatraz, buildPaintedLadies } from './sites.js';
import { GG_RED, salesforceTower, transamerica, coitTower, ferryBuilding, suspensionSpan, sailboat, ferryBoat, containerShip, gull } from './landmarks.js';
import { buildBlimp, buildPlane, buildFog } from './sky.js';
import type { CityCtx, NightLight, Updater } from './kit.js';
import type { Quality } from '../../../shared/types.js';

/** Points of light that fade in after dark: cable lights, deck lamps. */
type Glow = THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;

// Golden Gate: its towers (main span 1280 m) and, 343 m beyond each, the anchorages
const GG_S: [number, number] = [37.81450, -122.47740], GG_N: [number, number] = [37.82560, -122.47930];
// Bay Bridge: the west span's deck line, from the SF approach to the Yerba Buena tunnel
const BB_A: [number, number] = [37.78650, -122.39040], BB_B: [number, number] = [37.80810, -122.36730];

/**
 * Builds the city into `parent` (turned by CITY_YAW) once the data has loaded. Resolves with the
 * handles buildSF needs to dress it for the time of day. Never throws into the render loop: on a load
 * failure it logs and resolves null, and the office still works with an empty view.
 */
export async function buildRealCity(updaters: Updater[], quality: Quality) {
  const data = await loadCityData();
  setGeo(data);
  const group = new THREE.Group();
  group.rotation.y = CITY_YAW;
  const night: NightLight[] = [];
  const r = rng(415);
  const ctx: CityCtx = { group, updaters, night, quality, r };

  // the bay: flat toon water with little white wave dashes drifting across it
  const waves = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#dbe6ee'; g.fillRect(0, 0, w, h);
    const wr = rng(77);
    for (let i = 0; i < 26; i++) { const x = wr() * w, y = wr() * h, l = wr.range(14, 34); g.fillStyle = '#ffffff'; g.fillRect(x, y, l, 3); if (x + l > w) g.fillRect(x - w, y, l, 3); }
  }, { repeat: [120, 120] });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x3f86a8, map: waves, roughness: 0.5 });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), waterMat);
  water.rotation.x = -Math.PI / 2; water.position.y = SEA;
  group.add(water);
  updaters.push((dt, t) => { waterMat.map!.offset.set(t * 0.002, t * 0.0012); });

  // the city itself
  const excl = exclusions();
  const { streets, stats } = buildCityFromData(ctx, data, excl);
  buildPiers(ctx, data);
  const cars = buildStreetCars(ctx, streets);

  // landmarks at their true places
  const at = (k: keyof typeof SITES) => { const [x, z] = ll(...SITES[k]); return new THREE.Vector3(x, groundY(x, z), z); };
  const sf = salesforceTower(); sf.position.copy(at('salesforce')); group.add(sf); night.push(...sf.userData.night.map((mat: THREE.MeshStandardMaterial) => ({ mat, max: 1.1 })));
  const ta = transamerica(); ta.position.copy(at('transamerica')); group.add(ta); night.push(...ta.userData.night.map((mat: THREE.MeshStandardMaterial) => ({ mat, max: 2 })));
  const coit = coitTower(at('coit')); group.add(coit); night.push(...coit.userData.night.map((mat: THREE.MeshStandardMaterial) => ({ mat, max: 1.4 })));
  const fbp = at('ferry'); fbp.y = SEA + 3.5;
  const fb = ferryBuilding(fbp); fb.rotation.y = 3 * Math.PI / 4 - 0.2; group.add(fb); night.push(...fb.userData.night.map((mat: THREE.MeshStandardMaterial) => ({ mat, max: 1.4 })));
  {
    // Palace of Fine Arts: the rotunda by its lagoon
    const pfa = new THREE.Group();
    const salmon = new THREE.MeshStandardMaterial({ color: 0xe8b090, roughness: 0.8 });
    const rot = new THREE.Mesh(new THREE.CylinderGeometry(18, 20, 24, 8), salmon); rot.position.y = 12; pfa.add(rot);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(19, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc89070, roughness: 0.8 })); dome.position.y = 24; pfa.add(dome);
    for (let i = 0; i < 10; i++) { const a = -0.9 + i * 0.2, c = new THREE.Mesh(new THREE.BoxGeometry(5, 18, 5), salmon); c.position.set(Math.sin(a) * 70, 9, Math.cos(a) * 70 - 40); pfa.add(c); }
    pfa.position.copy(at('palace')); group.add(pfa);
  }
  {
    // Sutro Tower on its hill
    const sutro: THREE.BufferGeometry[] = [];
    const [sx, sz] = ll(37.75523, -122.45277), sgy = groundY(sx, sz);
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2;
      for (let k = 0; k < 10; k++) sutro.push(box(3, 30, 3, k % 2 ? 0xf4f0e8 : 0xd8402e, sx + Math.cos(a) * (40 - k * 2.5), sgy + k * 30, sz + Math.sin(a) * (40 - k * 2.5)));
    }
    for (let k = 0; k < 4; k++) sutro.push(box(90 - k * 10, 3, 3, 0xd8402e, sx, sgy + 120 + k * 50, sz));
    group.add(merged(sutro, vc({ roughness: 0.7 }), { cast: false, receive: false }));
  }
  const alcatraz = buildAlcatraz(ctx);
  const beacon = new THREE.PointLight(0xfff2c8, 0, 600, 1.5); beacon.position.copy(alcatraz.lamp); group.add(beacon);
  buildChurch(ctx);
  buildLombard(ctx);
  buildChinatown(ctx);
  buildPier39(ctx);
  buildMarina(ctx);
  buildPaintedLadies(ctx);
  buildCableCars(ctx);

  // --- the Golden Gate, bigger than life (COMPOSE.bridge) but at its true place --------------------
  const [sx, sz] = ll(...GG_S), [nx, nz] = ll(...GG_N);
  const gc = new THREE.Vector3((sx + nx) / 2, SEA, (sz + nz) / 2);
  const ggHolder = new THREE.Group();
  ggHolder.position.copy(gc);
  const ggYaw = Math.atan2(nx - sx, nz - sz);
  ggHolder.rotation.y = ggYaw; // local +z runs from the south tower to the north
  ggHolder.scale.set(COMPOSE.bridge * 0.9, COMPOSE.bridge, 1);
  group.add(ggHolder);
  const span = Math.hypot(nx - sx, nz - sz);
  const gg = suspensionSpan({ a: new THREE.Vector3(0, 0, -span / 2), b: new THREE.Vector3(0, 0, span / 2), towerH: SEA + 227, deckY: SEA + 67, color: GG_RED, towerStyle: 'deco', cableR: 4 });
  // suspensionSpan builds its piers at y = SEA; inside the holder (already at SEA) shift it down
  gg.position.y = -SEA;
  ggHolder.add(gg);
  night.push(...gg.userData.night.map((mat: THREE.MeshStandardMaterial) => ({ mat, max: 0.25 })), { mat: gg.userData.aviation, max: 2.2 });
  // the approach viaducts at each end, stepping down to the shore
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = s * (span / 2 + 343 + 60 + i * 60), y = SEA + 67 - SEA;
      ggHolder.add(new THREE.Mesh(box(10, y + 8, 10, 0xb8402c, 0, -8, z), vc()));
    }
    ggHolder.add(new THREE.Mesh(box(27, 6, 400, GG_RED, 0, 64, s * (span / 2 + 343 + 200)), vc()));
  }

  // --- the Bay Bridge's west span: two suspension spans and the center anchorage ------------------
  const bayLights: (Glow | undefined)[] = [gg.userData.cableLights, gg.userData.deckLamps];
  {
    const [ax, az] = ll(...BB_A), [bx, bz] = ll(...BB_B);
    const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    let t0 = 0; while (t0 < L && !isWater(ax + ux * t0, az + uz * t0)) t0 += 20;
    let t1 = L; while (t1 > t0 && !isWater(ax + ux * t1, az + uz * t1)) t1 -= 20;
    const P = (f: number) => new THREE.Vector3(ax + ux * lerp(t0, t1, f), 0, az + uz * lerp(t0, t1, f));
    const deckY = SEA + 58, towerH = SEA + 160;
    for (const [f0, f1] of [[0.12, 0.36], [0.64, 0.88]]) {
      const b = suspensionSpan({ a: P(f0), b: P(f1), towerH, deckY, color: 0xb8bcc0, towerStyle: 'x', cableR: 2.8 });
      group.add(b); night.push(...b.userData.night.map((mat: THREE.MeshStandardMaterial) => ({ mat, max: 0.5 }))); bayLights.push(b.userData.cableLights);
    }
    const anch = P(0.5); group.add(new THREE.Mesh(box(50, deckY - SEA + 20, 40, 0xc8ccd0, anch.x, SEA, anch.z), vc()));
  }

  // --- life: boats, ferries, a container ship, gulls, fog, the blimp and a plane ----------------------
  const boatSpots: [number, number][] = [];
  for (let i = 0; i < 4000 && boatSpots.length < (quality === 'low' ? 10 : 24); i++) {
    const x = r.range(-7000, 500), z = r.range(-6500, -1800);
    if (rawElev(x, z) < -8 && rawElev(x + 300, z) < -4 && rawElev(x - 300, z) < -4 && rawElev(x, z + 300) < -4 && rawElev(x, z - 300) < -4) boatSpots.push([x, z]);
  }
  const boats = boatSpots.map(([x, z]) => {
    const b = sailboat(r);
    b.userData = { cx: x, cz: z, rad: r.range(60, 260), sp: r.range(0.01, 0.03) * (r() < 0.5 ? -1 : 1), ph: r() * 6 };
    b.scale.setScalar(2.4); group.add(b); return b;
  });
  const ferries = [ferryBoat(), ferryBoat()];
  ferries.forEach((f) => { f.scale.setScalar(1.6); group.add(f); night.push({ mat: f.userData.night[0], max: 1.2 }); });
  const [fbx, fbz] = ll(37.7968, -122.3905), [sau, sauz] = ll(37.8560, -122.4770), [lark, larkz] = ll(37.8270, -122.3700);
  const routes = [[new THREE.Vector3(fbx, 0, fbz), new THREE.Vector3(sau, 0, sauz)], [new THREE.Vector3(fbx + 200, 0, fbz - 300), new THREE.Vector3(lark, 0, larkz)]];
  const ship = containerShip(r); group.add(ship);
  const [ggx, ggz] = [gc.x, gc.z];
  updaters.push((dt, t) => {
    for (const b of boats) {
      const d = b.userData; const a = d.ph + t * d.sp;
      b.position.set(d.cx + Math.cos(a) * d.rad, SEA + 0.5, d.cz + Math.sin(a) * d.rad);
      b.rotation.y = -a + (d.sp > 0 ? Math.PI : 0); b.rotation.z = Math.sin(t * 0.8 + d.ph) * 0.06 + 0.12;
    }
    ferries.forEach((f, i) => {
      const u = (Math.sin(t * 0.006 + i * 2) + 1) / 2;
      const [a, b] = routes[i];
      f.position.lerpVectors(a, b, u); f.position.y = SEA + 1;
      const dir = Math.cos(t * 0.006 + i * 2) > 0 ? 1 : -1;
      f.rotation.y = Math.atan2((b.x - a.x) * dir, (b.z - a.z) * dir);
    });
    // in from the ocean under the Gate, past Alcatraz, toward the Bay Bridge
    const su = (t * 0.0014) % 1;
    const p0 = new THREE.Vector3(ggx - 3500, 0, ggz + 300), p1 = new THREE.Vector3(ggx, 0, ggz), p2 = new THREE.Vector3(ggx + 5000, 0, ggz - 400), p3 = new THREE.Vector3(1800, 0, -2600);
    const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
    const pos = curve.getPointAt(su), tan = curve.getTangentAt(su);
    ship.position.set(pos.x, SEA + 2, pos.z); ship.rotation.y = Math.atan2(tan.x, tan.z) + Math.PI;
  });
  const gulls: THREE.Group[] = [];
  for (let i = 0; i < 6; i++) {
    const gl = gull();
    Object.assign(gl.userData, { rad: r.range(25, 90), y: r.range(-25, 20), sp: r.range(0.08, 0.16) * (r() < 0.5 ? 1 : -1), ph: r() * 6, cx: r.range(-60, 20), cz: r.range(-90, -50) });
    group.add(gl); gulls.push(gl);
  }
  updaters.push((dt, t) => {
    for (const gl of gulls) {
      const d = gl.userData; const a = d.ph + t * d.sp;
      gl.position.set(d.cx + Math.cos(a) * d.rad, d.y + Math.sin(t * 0.3 + d.ph) * 4, d.cz + Math.sin(a) * d.rad * 0.5);
      gl.rotation.y = -a + (d.sp > 0 ? Math.PI : 0);
      gl.rotation.z = (d.sp > 0 ? -1 : 1) * 0.3;
      const flap = Math.sin(t * 6 + d.ph) * (Math.sin(t * 0.5 + d.ph) > 0.3 ? 0.5 : 0.08);
      gl.userData.l.rotation.z = flap; gl.userData.r.rotation.z = -flap;
    }
  });
  const fogBanks = buildFog(ctx, quality, gc.x, gc.z);
  const blimp = buildBlimp(ctx);
  const plane = buildPlane(ctx);

  void GROUND;
  return { group, night, bayLights: bayLights.filter((p): p is Glow => !!p), beacon, water, fog: fogBanks.sprites, fogMat: fogBanks.mat, traffic: { lights: cars.lights }, alcatraz, blimp, plane, stats };
}
