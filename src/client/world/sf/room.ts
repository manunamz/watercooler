// A fancy corner office about forty floors up off Fremont and Market, looking out north-west over the
// real San Francisco: the Golden Gate ahead-left with the Marin headlands behind it, Transamerica dead
// ahead, Coit Tower, Pier 39 and Alcatraz ahead-right, Salesforce Tower right next door.
// The city is built from OpenStreetMap and USGS elevation data baked by scripts/bake-sf.ts (see
// realcity.ts); the office and the landmarks are hand-made, in the cozy toon style.
// Units are meters; the office floor is y = 0.

import * as THREE from 'three';
import { buildInterior, RH } from './interior';
import { buildOpenPlan } from './openplan';
import { buildRealCity } from './realcity';
import { buildClouds } from './landmarks';
import { CITY_YAW } from './geo';
import { clamp, disposeTree, merged, rng, skyDome, vc } from '../util';
import { toonify } from '../toon';
import type { Updater } from './kit';
import type { Pet, Quality, SfPhase } from '../../../shared/types';
import type { Room } from '../../core/rooms';

export { CITY_YAW };

// --- time of day -------------------------------------------------------------
// Tuned for flat toon shading with no tone mapping: light adds up to roughly 1 on a lit face
// (sun + hemi + amb is about PI), so nothing clips to white and the shade band never goes black.
// amb/ambC stand in for the environment light the toon materials don't see.
/** A time of day's light, sky and fog. */
interface Phase {
  env: number; amb: number; ambC: number; top: number; mid: number; bottom: number; sun: [number, number, number]; sunColor: number; sunI: number;
  hemi: [number, number, number]; fog: number; fogD: number; water: number; lights: number; room: number; cloud: number; moon?: boolean;
}
type PhaseId = Exclude<SfPhase, 'live'>;
const PHASES: Record<PhaseId, Phase> = {
  dawn: { env: 0.45, amb: 0.5, ambC: 0xffe4e0, top: 0x6a78b8, mid: 0xf6c4aa, bottom: 0x7a8a9a, sun: [0.95, 0.14, 0.2], sunColor: 0xffc49a, sunI: 1.5, hemi: [0xe6e8ff, 0x9a8070, 1.0], fog: 0xeec8bc, fogD: 0.0001, water: 0x7a9ab8, lights: 0.35, room: 0.7, cloud: 0xffd6d0 },
  day: { env: 0.6, amb: 0.45, ambC: 0xffffff, top: 0x5a9ae0, mid: 0xd4ecfa, bottom: 0x9ab0c0, sun: [0.35, 0.8, -0.45], sunColor: 0xfff1d6, sunI: 1.75, hemi: [0xfff5e6, 0xc9a27a, 1.2], fog: 0xd4e6f2, fogD: 0.00009, water: 0x4a9ac0, lights: 0, room: 0.55, cloud: 0xffffff },
  golden: { env: 0.5, amb: 0.45, ambC: 0xfff0e0, top: 0x5a78bc, mid: 0xf8cc96, bottom: 0x9a8a80, sun: [-0.44, 0.12, -0.9], sunColor: 0xffbc7a, sunI: 1.7, hemi: [0xffe8cc, 0x9a7a62, 1.05], fog: 0xf2d2b0, fogD: 0.0001, water: 0x6a8cb0, lights: 0.25, room: 0.75, cloud: 0xffe4c8 },
  dusk: { env: 0.3, amb: 0.45, ambC: 0xd8c8ff, top: 0x2e3468, mid: 0xec9a86, bottom: 0x4a3c58, sun: [-0.5, 0.04, -0.86], sunColor: 0xff9a64, sunI: 1.0, hemi: [0xc3b0ff, 0x5a3d4b, 0.95], fog: 0x9a7a90, fogD: 0.00011, water: 0x4a5a80, lights: 0.9, room: 1.0, cloud: 0xf0a8b4 },
  night: { env: 0.15, amb: 0.42, ambC: 0x8797cc, top: 0x0b1431, mid: 0x22305a, bottom: 0x0e1220, sun: [-0.3, 0.6, -0.7], sunColor: 0xa9bcff, sunI: 0.45, hemi: [0x4b5b90, 0x1d1b29, 0.7], fog: 0x1e2846, fogD: 0.00011, water: 0x1a2640, lights: 1.3, room: 1.15, moon: true, cloud: 0x4a5480 },
};

export function phaseForHour(h: number): PhaseId {
  if (h >= 5.5 && h < 8) return 'dawn';
  if (h >= 8 && h < 16.5) return 'day';
  if (h >= 16.5 && h < 19) return 'golden';
  if (h >= 19 && h < 20.5) return 'dusk';
  return 'night';
}

/** The data city once it's built (see buildRealCity). */
type City = Awaited<ReturnType<typeof buildRealCity>>;

export function buildSF({ quality = 'high', phase = 'live' }: { quality?: Quality; phase?: SfPhase }): Room {
  const group = new THREE.Group();
  const updaters: Updater[] = [];
  const statics: THREE.BufferGeometry[] = [], glossies: THREE.BufferGeometry[] = [];
  const r = rng(415);
  const phaseId = phase === 'live' ? phaseForHour(new Date().getHours() + new Date().getMinutes() / 60) : phase;
  const P = PHASES[phaseId] || PHASES.golden;

  let pet: Pet = 'corgi';
  const room = buildInterior(group, statics, glossies, updaters, r, { quality, openPlan: true });
  // the rest of the floor: open-plan desks and the people working at them
  // the floor fills and empties with the clock (a fixed time of day stands for a typical hour of it)
  const now = new Date();
  const hour = phase === 'live' ? now.getHours() + now.getMinutes() / 60 : { dawn: 7.5, day: 13, golden: 17.5, dusk: 19.5, night: 2.5 }[phaseId] ?? 13;
  const office = buildOpenPlan(group, updaters, quality, r, { hour });
  group.add(merged(statics, vc({ roughness: 0.75 })));
  group.add(merged(glossies, vc({ roughness: 0.3, metalness: 0.2 })));


  const sunDir = new THREE.Vector3(...P.sun).normalize();
  const sky = skyDome(20000, { top: P.top, mid: P.mid, bottom: P.bottom, sunDir, sunColor: P.sunColor, glow: phaseId === 'golden' || phaseId === 'dusk' ? 0.6 : 0.3, sunSize: P.moon ? 0.015 : 0.03 });
  group.add(sky);
  const clouds = buildClouds(r, quality);
  clouds.material.color.setHex(P.cloud);
  clouds.material.emissive = new THREE.Color(P.cloud); clouds.material.emissiveIntensity = P.moon ? 0.15 : 0.3;
  clouds.userData.noOutline = true;
  group.add(clouds);
  updaters.push((dt, t) => { clouds.rotation.y = t * 0.0012; });
  if (P.moon) {
    // stars
    const sr = rng(9); const pts = [];
    for (let i = 0; i < 900; i++) { const v = new THREE.Vector3(sr() - 0.5, sr() * 0.9 + 0.05, sr() - 0.5).normalize().multiplyScalar(18000); pts.push(v); }
    const sg = new THREE.BufferGeometry().setFromPoints(pts);
    group.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, sizeAttenuation: false, fog: false })));
  }

  // the city loads its baked data, then dresses itself for the time of day
  let city: City | null = null;
  const dress = (c: City) => {
    c.water.material.color.setHex(P.water);
    for (const { mat, max } of c.night) mat.emissiveIntensity = max * P.lights;
    for (const pts of c.bayLights) pts.material.opacity = Math.min(1, P.lights);
    c.beacon.intensity = P.lights > 0.5 ? 4e5 : 0;
    c.traffic.lights.material.opacity = clamp(P.lights, 0, 1);
    const fogTint = P.moon ? 0x6a7aa0 : phaseId === 'golden' || phaseId === 'dawn' ? 0xffe2cc : phaseId === 'dusk' ? 0xf0c0c8 : 0xffffff;
    for (const f of c.fog) f.material.color.setHex(fogTint);
    c.fogMat.color.setHex(fogTint); c.fogMat.emissive = new THREE.Color(fogTint); c.fogMat.emissiveIntensity = P.moon ? 0.12 : 0.25;
    // contrails only show against a bright sky; the blimp glows softly from its own floodlights at night
    c.plane.trailMat.opacity = P.moon ? 0 : phaseId === 'dusk' ? 0.12 : 0.35;
    c.blimp.envMat.emissiveIntensity = P.moon ? 0.22 : phaseId === 'dusk' ? 0.1 : 0;
    c.alcatraz.beamMat.opacity = P.moon ? 0.35 : 0;
    if (P.moon) updaters.push((dt, t) => { for (const p of c.bayLights) p.material.opacity = 0.75 + Math.sin(t * 2.1) * 0.25; });
  };
  buildRealCity(updaters, quality).then((c) => {
    // the skin may have been swapped out while the data loaded
    if (disposed) { disposeTree(c.group); return; }
    city = c; dress(c);
    // built after the skin was toonified, so it gets its toon materials here
    toonify(c.group);
    group.add(c.group);
  }).catch((e) => console.warn('sf: city data failed to load', e));
  let disposed = false;
  group.addEventListener('removed', () => { disposed = true; });
  void city;

  const lights = new THREE.Group(); group.add(lights);
  const hemi = new THREE.HemisphereLight(P.hemi[0], P.hemi[1], P.hemi[2]); lights.add(hemi);
  // toon materials ignore the environment map, so its share of the light comes in flat
  lights.add(new THREE.AmbientLight(P.ambC, P.amb));
  const sun = new THREE.DirectionalLight(P.sunColor, P.sunI);
  sun.position.copy(sunDir).multiplyScalar(30); sun.target.position.set(0, 0, 0);
  sun.castShadow = quality !== 'low';
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 80 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  lights.add(sun, sun.target);
  const warm = new THREE.PointLight(0xffd8a8, 7 * P.room, 10, 1.5); warm.position.set(0, RH - 1.1, -0.4);
  warm.castShadow = quality === 'high'; warm.shadow.bias = -0.002;
  const warm2 = new THREE.PointLight(0xffd0a0, 4 * P.room, 7, 1.6); warm2.position.set(3.9, RH - 1.2, -2.0);
  const warm3 = new THREE.PointLight(0xffe0b8, 3.5 * P.room, 7, 1.6); warm3.position.set(-1.2, RH - 1.1, 2.8);
  const warm4 = new THREE.PointLight(0xffc890, 2.5 * P.room, 5, 1.6); warm4.position.set(-4.9, 1.6, 2.6);
  lights.add(warm, warm2, warm3, warm4);
  // the open-plan floor: its ceiling panels glow, a warm wash keeps it from going dark at night,
  // and (above low quality) two broad lights over the desks
  office.panelMat.emissiveIntensity = 0.5 + P.room * 0.6;
  office.screenMat.emissiveIntensity = 0.5 + P.room * 0.5;
  for (const m of [office.staticMat, office.carpet]) { m.emissive = new THREE.Color(0xfff0dc); m.emissiveIntensity = 0.03 + P.room * 0.07; }
  if (quality !== 'low') {
    const o1 = new THREE.PointLight(0xfff0dc, 9 * P.room, 22, 1.2); o1.position.set(16, RH - 0.4, 2);
    const o2 = new THREE.PointLight(0xfff0dc, 9 * P.room, 22, 1.2); o2.position.set(8, RH - 0.4, 17);
    lights.add(o1, o2);
  }
  room.glowMat.emissiveIntensity = 0.7 + P.room * 0.5;
  room.fairyMat.emissiveIntensity = 0.5 + P.room * 0.8;
  // the glass glints read as glass by day; by night they just catch the lamps
  room.glint.opacity = P.moon ? 0.04 : phaseId === 'dusk' ? 0.06 : 0.1;

  return {
    group,
    // props that open a page when clicked
    links: room.bonsai ? [room.bonsai] : [],
    fog: new THREE.FogExp2(P.fog, P.fogD),
    background: P.mid,
    envIntensity: P.env,
    exposure: phaseId === 'night' ? 1.1 : 1.0,
    cup: 'latte',
    ambience: 'fancy',
    far: 30000,
    phase: phaseId,
    crowd: { hour, ...office.staffing, headcount: office.headcount, sleeperAt: office.sleeperAt },
    // (a getter: the pet can change while the room's up)
    get flavor() { return `You're in the cozy lounge corner of a big open-plan office floor about forty floors up in San Francisco, ${office.coffee ? `with the floor filling up behind you and a line of coworkers getting their morning coffee at the espresso bar` : office.staffing.share > 0.6 ? 'with dozens of other coworkers busy at their desk pods behind you' : office.staffing.share > 0 ? 'with people drifting in or heading home from the desk pods behind you' : office.staffing.sleeper ? 'with the desk pods behind you dark and empty except a couple of people working late, and one who has given up and is asleep on a cot by their desk' : 'with the desk pods behind you nearly empty, just a couple of people working late'}, and floor-to-ceiling windows looking out over the city and the bay: the Golden Gate Bridge off to the left with the fog rolling under it and the Marin headlands behind, the Transamerica Pyramid straight ahead, Coit Tower, Pier 39 and Alcatraz to the right, Salesforce Tower right next door. It's ${phaseId === 'night' ? 'night and the city is lit up' : phaseId === 'golden' ? 'golden hour' : phaseId === 'dusk' ? 'dusk' : phaseId === 'dawn' ? 'early morning' : 'daytime'}. Oat-milk lattes, ${pet === 'cat' ? 'the office cat asleep in its bed' : 'a corgi asleep in its bed'}, cucumber water in the cooler.`; },
    setPet(p: Pet) { pet = p; room.setPet(p); },
    update(dt: number, t: number) { for (const u of updaters) u(dt, t); },
  };
}
